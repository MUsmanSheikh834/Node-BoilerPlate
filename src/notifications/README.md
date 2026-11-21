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
Create `src/notifications/types/<anything>.js` (auto-discovered) or call `registerType(name, def)`:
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
Drop `src/notifications/providers/<name>.js` (auto-discovered) or call `registerProvider(p)`; the same name replaces the built-in:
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
- The old `notificationStrategy.execute(type, data)` and the legacy `notificationService` methods are a facade over this module.
- Worker: started by the service factory; call `notificationService.stop()` on shutdown (the timer is unref'd anyway).
- Click tracking is not implemented.
