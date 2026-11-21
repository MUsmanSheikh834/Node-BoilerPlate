// SMS channel: provider interface only. The built-in 'log' provider logs through pino (outside production, or when
// NOTIFICATIONS_SMS_PROVIDER=log). Apps register a real one (Twilio, SNS...) with registerProvider({ name: 'sms', ... }).
const { logger } = require('../../utils/logger');
const { getNotificationConfig } = require('../../config/notifications.config');

module.exports = {
  name: 'sms',
  isEnabled: () => getNotificationConfig().smsProvider === 'log',
  async send(notification, recipient) {
    if (!recipient?.phone) return { skipped: true, reason: 'no_phone' };
    logger.info({ to: recipient.phone, text: `${notification.title}: ${notification.body}`.slice(0, 160), notificationId: notification.id }, 'SMS (log provider)');
    return { providerMessageId: `log-${notification.id}` };
  }
};
