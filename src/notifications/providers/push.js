// Push channel via FCM (firebase-admin). Credentials come from env only: FIREBASE_SERVICE_ACCOUNT_JSON,
// FIREBASE_CREDENTIALS_PATH, or FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY (see notifications.config.js).
// Otherwise disabled.
//
// Message format (matches the Attendance backend):
// - mobile tokens get a visible push: `notification` { title, body } + `data`
// - web tokens (device platform 'web') get a data-only push with title/body inside `data`; the service worker
//   draws it, so the browser never shows it twice
// - a type can opt into a silent push for every platform with `push: { dataOnly: true }`
// - a type can pass FCM platform overrides: `push: { android, apns, webpush }` (merged over the defaults)
const { logger } = require('../../utils/logger');
const { getNotificationConfig } = require('../../config/notifications.config');
const { getType } = require('../notification.types');

const INVALID_TOKEN_CODES = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'];
let messaging = null;

const getMessaging = (firebase) => {
  if (!messaging) {
    const admin = require('firebase-admin');
    const app = admin.apps.find((a) => a && a.name === 'notifications')
      || admin.initializeApp({ credential: admin.credential.cert(firebase) }, 'notifications');
    messaging = app.messaging();
  }
  return messaging;
};

// FCM data values must be strings
const stringify = (obj) => Object.fromEntries(Object.entries(obj)
  .filter(([, v]) => v !== undefined && v !== null)
  .map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));

// Builds the FCM messages for one notification: up to one multicast for mobile and one for web
const buildMessages = (notification, devices, config = getNotificationConfig()) => {
  const options = (getType(notification.type) || {}).push || {};
  const high = ['high', 'urgent'].includes(notification.priority);
  const data = stringify({ ...notification.data, type: notification.type, notificationId: notification.id });
  const dataWithText = { ...data, ...stringify({ title: notification.title, body: notification.body }) };

  const android = {
    priority: high ? 'high' : 'normal',
    ...(config.fcmAndroidChannelId && !options.dataOnly ? { notification: { channelId: config.fcmAndroidChannelId } } : {}),
    ...(options.android || {})
  };
  const mobileTokens = devices.filter((d) => d.platform !== 'web').map((d) => d.token);
  const webTokens = devices.filter((d) => d.platform === 'web').map((d) => d.token);
  const messages = [];

  if (mobileTokens.length) {
    messages.push({
      tokens: mobileTokens,
      ...(options.dataOnly ? { data: dataWithText } : { notification: { title: notification.title, body: notification.body }, data }),
      android,
      ...(options.apns ? { apns: options.apns } : {}),
      ...(options.webpush ? { webpush: options.webpush } : {})
    });
  }
  if (webTokens.length) {
    messages.push({
      tokens: webTokens,
      data: dataWithText,
      webpush: { headers: { Urgency: high ? 'high' : 'normal' }, ...(options.webpush || {}) }
    });
  }
  return messages;
};

module.exports = {
  name: 'push',
  isEnabled: () => !!getNotificationConfig().firebase,
  buildMessages,
  async send(notification, recipient) {
    // devices carry the platform; older callers only pass deviceTokens (treated as mobile)
    const devices = recipient?.devices?.length
      ? recipient.devices
      : (recipient?.deviceTokens || []).map((token) => ({ token, platform: null }));
    if (!devices.length) return { skipped: true, reason: 'no_device' };

    const fcm = getMessaging(getNotificationConfig().firebase);
    let successCount = 0;
    const errors = [];
    const invalidTokens = [];
    for (const message of buildMessages(notification, devices)) {
      const response = await fcm.sendEachForMulticast(message);
      successCount += response.successCount;
      response.responses.forEach((r, i) => {
        if (r.success) return;
        errors.push(r.error);
        // Dead tokens (uninstalled app, expired or invalid token) are reported so the core removes them, as the Attendance backend does
        if (INVALID_TOKEN_CODES.includes(r.error?.code)) invalidTokens.push(message.tokens[i]);
      });
    }

    if (successCount === 0) {
      const err = new Error(errors[0]?.message || 'FCM send failed');
      err.permanent = errors.every((e) => INVALID_TOKEN_CODES.includes(e?.code));
      err.invalidTokens = invalidTokens;
      throw err;
    }
    if (errors.length) logger.warn({ failed: errors.length, notificationId: notification.id }, 'Some FCM tokens failed');
    return { providerMessageId: `fcm-${successCount}-of-${devices.length}`, invalidTokens };
  }
};

// LEGACY: previous single-multicast implementation (visible push to every token, no web/data-only handling)
// const { logger } = require('../../utils/logger');
// const { getNotificationConfig } = require('../../config/notifications.config');
//
// const INVALID_TOKEN_CODES = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'];
// let messaging = null;
//
// const getMessaging = (firebase) => {
//   if (!messaging) {
//     const admin = require('firebase-admin');
//     const app = admin.apps.find((a) => a && a.name === 'notifications')
//       || admin.initializeApp({ credential: admin.credential.cert(firebase) }, 'notifications');
//     messaging = app.messaging();
//   }
//   return messaging;
// };
//
// module.exports = {
//   name: 'push',
//   isEnabled: () => !!getNotificationConfig().firebase,
//   async send(notification, recipient) {
//     const tokens = recipient?.deviceTokens || [];
//     if (!tokens.length) return { skipped: true, reason: 'no_device' };
//     const data = Object.fromEntries(Object.entries({ ...notification.data, type: notification.type, notificationId: notification.id })
//       .map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
//     const response = await getMessaging(getNotificationConfig().firebase).sendEachForMulticast({
//       tokens,
//       notification: { title: notification.title, body: notification.body },
//       data,
//       android: { priority: ['high', 'urgent'].includes(notification.priority) ? 'high' : 'normal' }
//     });
//     const errors = response.responses.filter((r) => !r.success).map((r) => r.error);
//     // Dead tokens (uninstalled app, expired or invalid token) are reported so the core removes them, as the Attendance backend does
//     const invalidTokens = response.responses
//       .map((r, i) => (!r.success && INVALID_TOKEN_CODES.includes(r.error?.code) ? tokens[i] : null))
//       .filter(Boolean);
//     if (response.successCount === 0) {
//       const err = new Error(errors[0]?.message || 'FCM send failed');
//       err.permanent = errors.every((e) => INVALID_TOKEN_CODES.includes(e?.code));
//       err.invalidTokens = invalidTokens;
//       throw err;
//     }
//     if (errors.length) logger.warn({ failed: errors.length, notificationId: notification.id }, 'Some FCM tokens failed');
//     return { providerMessageId: `fcm-${response.successCount}-of-${tokens.length}`, invalidTokens };
//   }
// };
// END LEGACY
