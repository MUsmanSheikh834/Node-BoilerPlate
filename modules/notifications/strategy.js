const { logger } = require('../../core/logger/logger');
const { AppError, ValidationError } = require('../../core/errors/errors');
// LEGACY: unused (path is not referenced)
// const path = require('path');
// LEGACY: unused (fs is not referenced)
// const fs = require('fs').promises;
const { getNotificationCore, registry, types: notificationTypesRegistry } = require('./lib/wiring');


// Email templates
const emailTemplates = {
  'welcome': {
    subject: 'Welcome to {{appName}}!',
    template: `
      <h1>Welcome {{name}}!</h1>
      <p>Thank you for joining {{appName}}. We're excited to have you on board.</p>
      <p>Get started by exploring our features and setting up your profile.</p>
    `
  },
  'email-verification': {
    subject: 'Verify Your Email Address',
    template: `
      <h1>Hi {{name}},</h1>
      <p>Please verify your email address by clicking the link below:</p>
      <a href="{{verificationLink}}" style="padding: 10px 20px; background: #007bff; color: white; text-decoration: none; border-radius: 5px;">Verify Email</a>
      <p>This link will expire in 24 hours.</p>
    `
  },
  'password-reset': {
    subject: 'Password Reset Request',
    template: `
      <h1>Hi {{name}},</h1>
      <p>We received a request to reset your password. Click the link below to reset it:</p>
      <a href="{{resetLink}}" style="padding: 10px 20px; background: #007bff; color: white; text-decoration: none; border-radius: 5px;">Reset Password</a>
      <p>If you didn't request this, please ignore this email.</p>
      <p>This link will expire in 1 hour.</p>
    `
  },
  'order-confirmation': {
    subject: 'Order Confirmation - #{{order.orderNumber}}',
    template: `
      <h1>Thank you for your order, {{user.firstName}}!</h1>
      <p>Your order #{{order.orderNumber}} has been confirmed.</p>
      <h2>Order Details:</h2>
      <ul>
        {{#each order.items}}
        <li>{{this.name}} x {{this.quantity}} - {{this.price}}</li>
        {{/each}}
      </ul>
      <p><strong>Total: {{order.total}}</strong></p>
      <p>We'll send you another email when your order ships.</p>
    `
  },
  'order-shipped': {
    subject: 'Your Order Has Been Shipped! - #{{order.orderNumber}}',
    template: `
      <h1>Great news, {{user.firstName}}!</h1>
      <p>Your order #{{order.orderNumber}} has been shipped.</p>
      <p><strong>Tracking Number:</strong> {{trackingNumber}}</p>
      <p><strong>Carrier:</strong> {{carrier}}</p>
      <a href="https://track.example.com/{{trackingNumber}}" style="padding: 10px 20px; background: #28a745; color: white; text-decoration: none; border-radius: 5px;">Track Package</a>
    `
  },
  'order-delivered': {
    subject: 'Your Order Has Been Delivered - #{{order.orderNumber}}',
    template: `
      <h1>Hi {{user.firstName}},</h1>
      <p>Your order #{{order.orderNumber}} has been delivered.</p>
      <p>Thank you for shopping with us!</p>
    `
  }
};

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const lookup = (scope, keyPath) => keyPath.split('.').reduce(
  (value, key) => (value === null || value === undefined ? undefined : value[key]),
  scope
);

// Minimal renderer: {{#each path}}...{{/each}} blocks, then {{a.b}} / {{this.x}} placeholders (values are HTML-escaped)
const renderTemplate = (template, scope) => {
  const withLoops = template.replace(/{{#each\s+([\w.]+)}}([\s\S]*?){{\/each}}/g, (match, listPath, body) => {
    const list = lookup(scope, listPath);
    if (!Array.isArray(list)) return '';
    return list.map(item => renderTemplate(body, { ...scope, this: item })).join('');
  });

  return withLoops.replace(/{{\s*([\w.]+)\s*}}/g, (match, keyPath) => {
    const value = lookup(scope, keyPath);
    return value === null || value === undefined ? '' : escapeHtml(value);
  });
};

// Notification channels
const notificationChannels = {
  email: {
    async send(data) {
      const { to, subject, template, data: templateData = {} } = data;

      if (!to) {
        throw new ValidationError('Recipient email address is required');
      }

      logger.info({ to, subject, template }, 'Sending email');

      // In production, integrate with email service (SendGrid, AWS SES, etc.)
      // For now, simulate email sending

      const emailTemplate = emailTemplates[template];
      if (!emailTemplate) {
        throw new ValidationError(`Email template '${template}' not found`);
      }

      // Simple template rendering (in production, use a proper template engine)
      // Replace placeholders
      const html = renderTemplate(emailTemplate.template, templateData);
      const emailSubject = subject || renderTemplate(emailTemplate.subject, templateData);

      return {
        success: true,
        messageId: `email_${Date.now()}`,
        to,
        subject: emailSubject,
        html
      };
    }
  },

  sms: {
    async send(data) {
      const { to, message } = data;
      
      // In production, integrate with SMS service (Twilio, AWS SNS, etc.)

      if (!to || !message) {
        throw new ValidationError('Phone number and message are required for SMS');
      }

      logger.info({ to }, 'Sending SMS');

      return {
        success: true,
        messageId: `sms_${Date.now()}`,
        to,
        characterCount: message.length
      };
    }
  },

  push: {
    async send(data) {
      const { userId, title, body: _body, data: _pushData } = data;
      
      logger.info({ userId, title }, 'Sending push notification');
      
      // In production, integrate with push notification service (FCM, APNS, etc.)
      
      return {
        success: true,
        notificationId: `push_${Date.now()}`,
        userId,
        title
      };
    }
  },

  webhook: {
    async send(data) {
      const { url, payload, headers = {} } = data;
      
      logger.info({ url }, 'Sending webhook');
      
      // In production, make actual HTTP request
      const axios = require('axios');
      
      try {
        const response = await axios.post(url, payload, { headers });
        
        return {
          success: true,
          statusCode: response.status,
          webhookId: `webhook_${Date.now()}`
        };
      } catch (error) {
        throw new AppError(`Webhook failed: ${error.message}`, 502, 'WEBHOOK_FAILED');
      }
    }
  }
};

// Notification types mapping
const notificationTypes = {
  'welcome': {
    channels: ['email'],
    template: 'welcome',
    handler: async (data) => ({
      to: data.user.email,
      subject: 'Welcome!',
      template: 'welcome',
      data: {
        name: data.user.firstName,
        appName: 'Our App'
      }
    })
  },

  'order-confirmation': {
    channels: ['email', 'sms'],
    template: 'order-confirmation',
    handler: async (data) => ({
      email: {
        to: data.user.email,
        template: 'order-confirmation',
        data: {
          user: data.user,
          order: data.order
        }
      },
      sms: {
        to: data.user.phone || data.order.shippingAddress?.phone,
        message: `Order #${data.order.orderNumber} confirmed! Total: $${data.order.total}`
      }
    })
  },

  'order-shipped': {
    channels: ['email', 'push'],
    template: 'order-shipped',
    handler: async (data) => ({
      email: {
        to: data.user.email,
        template: 'order-shipped',
        data: {
          user: data.user,
          order: data.order,
          trackingNumber: data.trackingNumber,
          carrier: data.carrier
        }
      },
      push: {
        userId: data.user.id,
        title: 'Order Shipped!',
        body: `Your order #${data.order.orderNumber} is on its way!`,
        data: {
          orderId: data.order.id,
          trackingNumber: data.trackingNumber
        }
      }
    })
  }
  ,

  'order-delivered': {
    channels: ['email'],
    template: 'order-delivered',
    handler: async (data) => ({
      email: {
        to: data.user.email,
        template: 'order-delivered',
        data: {
          user: data.user,
          order: data.order
        }
      }
    })
  }
};

// Strategy implementation
// Maps the legacy call shapes ({ user, order, trackingNumber, ... }) to the flat template data of the new registry.
// Never copies the whole user object: notification data is persisted.
const toTemplateData = (data = {}) => {
  const { user, order, ...rest } = data;
  return {
    ...rest,
    name: user?.firstName || rest.name,
    ...(order ? { orderId: order.id, orderNumber: order.orderNumber, total: order.total } : {})
  };
};

const DIRECT_CHANNELS = ['email', 'sms', 'push'];

const createNotificationStrategy = (deps = {}) => {
  const core = deps.models ? getNotificationCore({ models: deps.models }) : null;
  const legacy = createLegacyNotificationStrategy();

  return {
    ...legacy,

    // Facade over the notification module (modules/notifications). Unknown types / the webhook channel fall back to the legacy code.
    async execute(type, data = {}) {
      if (core && DIRECT_CHANNELS.includes(type)) {
        // Direct one-off channel send (no persistence); a legacy email template is rendered here
        const payload = { ...data };
        if (type === 'email' && data.template) {
          const template = emailTemplates[data.template];
          if (!template) throw new ValidationError(`Email template '${data.template}' not found`);
          payload.title = data.subject || renderTemplate(template.subject, data.data || {});
          payload.body = payload.title;
          payload.html = renderTemplate(template.template, data.data || {});
        } else {
          payload.title = data.subject || data.title || '';
          payload.body = data.message || data.body || '';
        }
        const result = await core.sendDirect(type, payload);
        logger.info({ channel: type }, 'Direct notification sent');
        return result;
      }

      if (core && notificationTypesRegistry.getType(type)) {
        const userId = data.userId || data.user?.id;
        const result = await core.notify({ userId, type, data: toTemplateData(data), tenantId: data.tenantId });
        const results = {};
        for (const d of result.deliveries) results[d.channel] = { success: d.status !== 'failed', status: d.status };
        return { success: true, type, notifications: result.notifications.map((n) => n.id), results };
      }

      return legacy.execute(type, data);
    },

    addChannel(name, handler) {
      // Legacy handler shape ({ send(data) }). New channels should use registerProvider() from modules/notifications.
      return legacy.addChannel(name, handler);
    },

    addType(name, config) {
      if (config && typeof config.title === 'string' && typeof config.body === 'string') notificationTypesRegistry.registerType(name, config);
      return legacy.addType(name, config);
    },

    getChannels() {
      return [...new Set([...legacy.getChannels(), ...registry.listChannels()])];
    },

    getTypes() {
      return [...new Set([...legacy.getTypes(), ...notificationTypesRegistry.listTypes()])];
    }
  };
};

// LEGACY: the original strategy (simulated channels, hard-coded types); still the fallback for what the registry does not know
const createLegacyNotificationStrategy = () => {
  return {
    async execute(type, data) {
      try {
        // Handle direct channel execution
        if (notificationChannels[type]) {
          return await notificationChannels[type].send(data);
        }

        // Handle notification type execution
        const notificationType = notificationTypes[type];
        if (!notificationType) {
          throw new ValidationError(`Unknown notification type: ${type}`);
        }

        const results = {};
        const notificationData = await notificationType.handler(data);

        // Send through each configured channel
        for (const channel of notificationType.channels) {
          try {
            const channelData = notificationData[channel] || notificationData;
            
            if (channelData && notificationChannels[channel]) {
              results[channel] = await notificationChannels[channel].send(channelData);
            }
          } catch (error) {
            logger.error({ err: error, type, channel }, 'Failed to send notification');
            results[channel] = {
              success: false,
              error: error.message
            };
          }
        }

        return {
          success: true,
          type,
          results
        };

      } catch (error) {
        logger.error({ err: error, type }, 'Notification strategy execution failed');
        throw error;
      }
    },

    // Add new notification channel
    addChannel(name, handler) {
      notificationChannels[name] = handler;
    },

    // Add new notification type
    addType(name, config) {
      notificationTypes[name] = config;
    },

    // Get available channels
    getChannels() {
      return Object.keys(notificationChannels);
    },

    // Get available types
    getTypes() {
      return Object.keys(notificationTypes);
    },

    // Add email template
    addEmailTemplate(name, template) {
      emailTemplates[name] = template;
    }
  };
};

module.exports = { createNotificationStrategy, createLegacyNotificationStrategy };