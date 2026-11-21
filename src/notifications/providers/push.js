// Push channel via FCM (firebase-admin) when FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY are set.
// Otherwise disabled. Credentials come from env only.
const { logger } = require('../../utils/logger');
const { getNotificationConfig } = require('../../config/notifications.config');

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

module.exports = {
  name: 'push',
  isEnabled: () => !!getNotificationConfig().firebase,
  async send(notification, recipient) {
    const tokens = recipient?.deviceTokens || [];
    if (!tokens.length) return { skipped: true, reason: 'no_device' };
    const data = Object.fromEntries(Object.entries({ ...notification.data, type: notification.type, notificationId: notification.id })
      .map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
    const response = await getMessaging(getNotificationConfig().firebase).sendEachForMulticast({
      tokens,
      notification: { title: notification.title, body: notification.body },
      data,
      android: { priority: ['high', 'urgent'].includes(notification.priority) ? 'high' : 'normal' }
    });
    const errors = response.responses.filter((r) => !r.success).map((r) => r.error);
    // Dead tokens (uninstalled app, expired or invalid token) are reported so the core removes them, as the Attendance backend does
    const invalidTokens = response.responses
      .map((r, i) => (!r.success && INVALID_TOKEN_CODES.includes(r.error?.code) ? tokens[i] : null))
      .filter(Boolean);
    if (response.successCount === 0) {
      const err = new Error(errors[0]?.message || 'FCM send failed');
      err.permanent = errors.every((e) => INVALID_TOKEN_CODES.includes(e?.code));
      err.invalidTokens = invalidTokens;
      throw err;
    }
    if (errors.length) logger.warn({ failed: errors.length, notificationId: notification.id }, 'Some FCM tokens failed');
    return { providerMessageId: `fcm-${response.successCount}-of-${tokens.length}`, invalidTokens };
  }
};
