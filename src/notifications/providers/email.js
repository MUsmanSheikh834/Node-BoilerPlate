// Email channel. SMTP (nodemailer) when SMTP_HOST is set; otherwise a 'log' provider that only logs through pino
// outside production. In production without SMTP the channel is disabled.
const { logger } = require('../../utils/logger');
const { getNotificationConfig } = require('../../config/notifications.config');
const { getType, renderType } = require('../notification.types');
const { escapeHtml } = require('../notification.template');

let transport = null;
let transportKey = null;

const getTransport = (smtp) => {
  const key = JSON.stringify(smtp);
  if (!transport || transportKey !== key) {
    const nodemailer = require('nodemailer');
    transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined
    });
    transportKey = key;
  }
  return transport;
};

// Rendered again here with HTML escaping, so data values can never inject markup into the email
const buildMessage = (notification) => {
  const definition = getType(notification.type);
  const rendered = definition
    ? renderType(definition, notification.data || {}, { escape: true })
    : { title: escapeHtml(notification.title), body: escapeHtml(notification.body) };
  const subject = definition?.emailSubject
    ? renderType({ title: definition.emailSubject, body: '' }, notification.data || {}).title
    : notification.title;
  return {
    subject,
    text: notification.body,
    html: notification.html || `<h2>${rendered.title}</h2><p>${rendered.body.replace(/\n/g, '<br>')}</p>`
  };
};

module.exports = {
  name: 'email',
  buildMessage,
  isEnabled: () => { const c = getNotificationConfig(); return !!c.smtp || !c.isProd; },
  async send(notification, recipient) {
    if (!recipient?.email) return { skipped: true, reason: 'no_email' };
    const config = getNotificationConfig();
    const message = buildMessage(notification);
    if (!config.smtp) {
      logger.info({ to: recipient.email, subject: message.subject, notificationId: notification.id }, 'Email (log provider)');
      return { providerMessageId: `log-${notification.id || Date.now()}` };
    }
    const info = await getTransport(config.smtp).sendMail({ from: config.emailFrom, to: recipient.email, ...message });
    return { providerMessageId: info.messageId };
  }
};
