// Webhook channel: POSTs the notification as JSON to NOTIFICATIONS_WEBHOOK_URL (signed with HMAC-SHA256 in
// x-notification-signature when NOTIFICATIONS_WEBHOOK_SECRET is set). Disabled without a URL.
const crypto = require('crypto');
const axios = require('axios');
const { getNotificationConfig } = require('../../config/notifications.config');

module.exports = {
  name: 'webhook',
  isEnabled: () => !!getNotificationConfig().webhook,
  async send(notification, recipient) {
    const { url, secret } = getNotificationConfig().webhook;
    const payload = JSON.stringify({
      id: notification.id, type: notification.type, title: notification.title, body: notification.body,
      data: notification.data, priority: notification.priority, userId: notification.userId,
      tenantId: notification.tenantId || null, recipient: recipient ? { id: recipient.id } : null
    });
    const headers = { 'content-type': 'application/json' };
    if (secret) headers['x-notification-signature'] = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    try {
      const res = await axios.post(url, payload, { headers, timeout: 10000 });
      return { providerMessageId: `webhook-${res.status}` };
    } catch (err) {
      const status = err.response?.status;
      err.permanent = !!status && status >= 400 && status < 500 && ![408, 429].includes(status);
      throw err;
    }
  }
};
