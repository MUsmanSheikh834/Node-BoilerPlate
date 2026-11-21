# Notifications

Domain-agnostic notification module: persisted notifications, one delivery per channel, user preferences,
retries with backoff, fallback channels, real-time push. Drop it into any project; nothing here knows about orders.

```
notify() -> notifications + notification_deliveries (one tx) -> RabbitMQ `notifications.dispatch` (inline if down)
         -> provider.send() -> sent | retry (nextAttemptAt, exponential backoff) | failed -> fallback channel
```
`in_app` deliveries run inline and are pushed to Socket.IO namespace `/notifications`, room `user:<id>`, event `notification:new`.

## Send a notification
```js
const notificationService = container.resolve('notificationService');
await notificationService.notify({ userId, /* or userIds: [...] */ type: 'order-shipped', data: { orderNumber: 'A1' }, channels: ['email'], tenantId: 'acme' });
```
`channels` is optional (defaults to the type's channels; `in_app` is always added). Call it after your DB commit, best effort.
Channels switched off by the user or without a configured provider are stored as `skipped` deliveries (never sent).

## Add a type
Create `modules/notifications/types/<anything>.js` (auto-discovered) or call `registerType(name, def)`:
```js
module.exports = {
  'invoice-paid': {
    title: 'Invoice {{number}} paid',          // {{var}}, {{a.b}}, {{#each list}}{{this.x}}{{/each}}
    body: 'We received {{amount}}.',
    emailSubject: 'Invoice {{number}}',        // optional
    channels: ['in_app', 'email'],
    priority: 'normal',                        // low | normal | high | urgent (urgent ignores quiet hours)
    fallbacks: { push: 'sms' },                // optional, overrides NOTIFICATIONS_FALLBACKS
    unreadFallback: { channel: 'sms', afterMs: 600000 } // optional: backup if still unread
  }
};
```
Values are HTML-escaped in emails only.

## Add a provider
Drop `modules/notifications/providers/<name>.js` (auto-discovered) or call `registerProvider(p)`; the same name replaces the built-in:
```js
module.exports = {
  name: 'sms',
  isEnabled: () => !!process.env.TWILIO_SID,
  async send(notification, recipient) {   // recipient: { id, email, phone, firstName, deviceTokens }
    // return { providerMessageId } or { skipped: true, reason }; throw to fail (err.permanent = true: no retry)
  }
};
```
Built in: `in_app` (always), `email` (SMTP, else `log` outside production), `push` (FCM), `sms` (`log`), `webhook`.
A channel without config is disabled; boot never fails because of it.

## Env vars
| Var | Default | Meaning |
|---|---|---|
| `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_SECURE` (false), `SMTP_USER`, `SMTP_PASS` | unset | enable SMTP email (else log provider outside production) |
| `NOTIFICATIONS_EMAIL_FROM` (or `SMTP_FROM`) | `no-reply@localhost` | From address |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | unset | enable FCM push (`\n` allowed in the key) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | unset | alternative: the whole service account JSON (or base64); takes precedence |
| `FIREBASE_CREDENTIALS_PATH` | unset | alternative: path to the service account JSON file (outside the repo) |
| `FCM_ANDROID_CHANNEL_ID` | unset | Android notification channel for visible pushes |
| `NOTIFICATIONS_SMS_PROVIDER` | `log` outside production, unset in production | `log` enables the log SMS provider |
| `NOTIFICATIONS_WEBHOOK_URL`, `NOTIFICATIONS_WEBHOOK_SECRET` | unset | enable webhook (HMAC in `x-notification-signature`) |
| `NOTIFICATIONS_WORKER_ENABLED` | `true` (`false` in test) | interval worker: retries, deferred sends, unread fallbacks |
| `NOTIFICATIONS_WORKER_INTERVAL_MS` | 30000 | worker period |
| `NOTIFICATIONS_MAX_ATTEMPTS` | 5 | attempts before a delivery fails permanently |
| `NOTIFICATIONS_RETRY_BASE_MS`, `NOTIFICATIONS_RETRY_MAX_MS` | 30000, 3600000 | backoff `base * 2^(n-1)`, capped |
| `NOTIFICATIONS_FALLBACKS` | `push:sms` | `channel:fallback,...` used when a channel fails permanently |
| `NOTIFICATIONS_QUEUE_ENABLED` | `true` | `false` = always dispatch inline |

## API (`/api/v1/notifications`, Bearer JWT)
| Route | Who | Purpose |
|---|---|---|
| `GET /?page&limit&unread` | owner | my notifications (paginated) |
| `GET /unread-count` | owner | `{ count }` |
| `PATCH /:notificationId/read` | owner only (403 otherwise) | mark one read |
| `POST /read-all` | owner | mark all read |
| `GET`/`PUT /preferences` | owner | `{ preferences: [{ type?, channel?, enabled?, quietStart?, quietEnd?, timezone? }] }`; `*` = any; the `*`/`*` row holds quiet hours (HH:MM), which hold back push/sms |
| `POST`/`DELETE /devices` | owner | register / remove a push token `{ token, platform? }` |
| `POST /admin/send` | admin | `{ userIds, title, body, channels?, tenantId?, priority? }` |
| `GET /admin/stats?tenantId&period` | admin | notifications, read/unread, deliveries per channel and status |

Socket.IO `/notifications`: `notification:mark-read { notificationId }`, `notification:mark-all-read` (both call the mediator).

## Notes
- Tables: `notifications`, `notification_deliveries`, `notification_preferences`, `notification_devices` (migration `20261121000000-create-notifications`).
- Moved to `modules/notifications/` in phase 4a (old `src/` paths are LEGACY shims). The module has no public facade exports: use DI (`notificationService`) or events.
- Orders no longer calls this module. It emits `order.created`, `order.paid`, `order.cancelled`, `order.refunded`, `order.shipped`, `order.delivered` (plain payload `{ orderId, orderNumber, userId, total, ... }`) with `events.emitAfterCommit`; `events.js` maps each to the matching type (`order-confirmation`, `payment-confirmed`, `order-cancelled`, `order-refunded`, `order-shipped`, `order-delivered`) for the order owner.
- The old `notificationStrategy.execute(type, data)` and the legacy `notificationService` methods are a facade over this module.
- Worker: started by the service factory; call `notificationService.stop()` on shutdown (the timer is unref'd anyway).
- Click tracking is not implemented.

## Push (FCM) message format

- Mobile devices get a visible push: `notification` { title, body } plus string `data` (`type`, `notificationId`, your data).
- Devices registered with `platform: 'web'` get a **data-only** push with `title`/`body` inside `data`; the web service worker shows it (see `scripts/dev/fcm-test/firebase-messaging-sw.js`), so the browser never shows it twice.
- A type can send silent pushes everywhere, or pass FCM platform overrides:
  ```js
  'session-ended': { title: '...', body: '...', channels: ['push'], push: { dataOnly: true } },
  'order-shipped': { ..., push: { android: { ttl: 3600000 }, apns: { headers: { 'apns-priority': '10' } }, webpush: { headers: { TTL: '3600' } } } }
  ```
- Tokens FCM reports as invalid or unregistered are removed from `notification_devices` automatically.
- The service account and the app (mobile or web) must belong to the same Firebase project; test end to end with `scripts/dev/fcm-test`.

## Transports (phase 5c)

`socket.js`: `notification:mark-read` and `notification:mark-all-read` on the `/notifications` namespace (the namespace, its auth and the `notification:new` pub/sub broadcast are core plumbing in `core/transports/socketio`). `mqtt.js`: `alerts/+` (stores the alert, then notifies by level).
