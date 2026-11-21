const { publishToRabbit, publishToKafka } = require('../../core/config/queue');
const { logger } = require('../../core/logger/logger');
const { ValidationError } = require('../../core/errors/errors');

// LEGACY: the original service. Still the base of createNotificationService below; its sendInAppNotification
// (never persisted, only published) and getNotificationStats (hard-coded numbers) are superseded there.
const createLegacyNotificationService = ({ notificationStrategy }) => {
  return {
    async sendEmail(to, subject, template, data) {
      try {
        const result = await notificationStrategy.execute('email', {
          to,
          subject,
          template,
          data
        });

        logger.info({ to, subject }, 'Email sent');
        return result;

      } catch (error) {
        logger.error({ err: error }, 'Error sending email');
        throw error;
      }
    },

    async sendSMS(to, message) {
      try {
        const result = await notificationStrategy.execute('sms', {
          to,
          message
        });

        logger.info({ to }, 'SMS sent');
        return result;

      } catch (error) {
        logger.error({ err: error }, 'Error sending SMS');
        throw error;
      }
    },

    async sendPushNotification(userId, title, body, data = {}) {
      try {
        const result = await notificationStrategy.execute('push', {
          userId,
          title,
          body,
          data
        });

        logger.info({ userId, title }, 'Push notification sent');
        return result;

      } catch (error) {
        logger.error({ err: error }, 'Error sending push notification');
        throw error;
      }
    },

    async sendInAppNotification(userId, type, message, data = {}) {
      try {
        // Store notification in database
        const notification = {
          userId,
          type,
          message,
          data,
          read: false,
          createdAt: new Date()
        };

        // Publish to real-time channel
        await publishToRabbit('events', 'notification.in-app', notification);

        logger.info({ userId, type }, 'In-app notification sent');
        return notification;

      } catch (error) {
        logger.error({ err: error }, 'Error sending in-app notification');
        throw error;
      }
    },

    async sendBulkEmails(recipients, subject, template, commonData = {}) {
      try {
        const results = [];
        
        // Process in batches to avoid overwhelming the system
        const batchSize = 100;
        for (let i = 0; i < recipients.length; i += batchSize) {
          const batch = recipients.slice(i, i + batchSize);
          
          const batchPromises = batch.map(recipient => 
            this.sendEmail(
              recipient.email,
              subject,
              template,
              { ...commonData, ...recipient.data }
            ).catch(error => ({
              email: recipient.email,
              error: error.message
            }))
          );

          const batchResults = await Promise.all(batchPromises);
          results.push(...batchResults);
        }

        const successful = results.filter(r => !r.error).length;
        const failed = results.filter(r => r.error).length;

        logger.info({ successful, failed }, 'Bulk email sent');
        return { successful, failed, results };

      } catch (error) {
        logger.error({ err: error }, 'Error sending bulk emails');
        throw error;
      }
    },

    async scheduleNotification(type, scheduledTime, data) {
      try {
        const delay = new Date(scheduledTime).getTime() - Date.now();

        if (Number.isNaN(delay)) {
          throw new ValidationError('Invalid scheduled time');
        }
        
        if (delay <= 0) {
          throw new ValidationError('Scheduled time must be in the future');
        }

        // Publish to delayed queue
        await publishToRabbit('events', 'notification.scheduled', {
          type,
          data,
          scheduledTime
        }, {
          headers: {
            'x-delay': delay
          }
        });

        logger.info({ scheduledTime }, 'Notification scheduled');
        return { scheduled: true, scheduledTime };

      } catch (error) {
        logger.error({ err: error }, 'Error scheduling notification');
        throw error;
      }
    },

    async getNotificationTemplates() {
      return {
        'welcome': {
          subject: 'Welcome to Our Platform!',
          template: 'welcome-email'
        },
        'email-verification': {
          subject: 'Verify Your Email Address',
          template: 'email-verification'
        },
        'password-reset': {
          subject: 'Password Reset Request',
          template: 'password-reset'
        },
        'order-confirmation': {
          subject: 'Order Confirmation',
          template: 'order-confirmation'
        },
        'order-shipped': {
          subject: 'Your Order Has Been Shipped!',
          template: 'order-shipped'
        },
        'order-delivered': {
          subject: 'Your Order Has Been Delivered',
          template: 'order-delivered'
        }
      };
    },

    async trackNotification(notificationId, event) {
      try {
        // Track notification events (sent, opened, clicked, etc.)
        await publishToKafka('notification-events', {
          notificationId,
          event,
          timestamp: new Date()
        });

        logger.info({ notificationId, event }, 'Notification event tracked');
        return true;

      } catch (error) {
        logger.error({ err: error }, 'Error tracking notification');
        return false;
      }
    },

    async getNotificationStats(userId, _period = '7d') {
      // This would typically query a time-series database
      // For now, returning mock data
      return {
        sent: {
          email: 45,
          sms: 12,
          push: 78,
          inApp: 134
        },
        opened: {
          email: 32,
          push: 65,
          inApp: 120
        },
        clicked: {
          email: 28,
          push: 45,
          inApp: 98
        }
      };
    }
  };
};

// Facade: the legacy API (sendEmail, sendSMS, sendPushNotification, sendInAppNotification, sendBulkEmails,
// scheduleNotification, getNotificationTemplates, trackNotification, getNotificationStats) keeps working, now backed
// by the notification module in modules/notifications/lib; the new methods below are what the mediator calls.
const { getNotificationCore } = require('./lib/wiring');
const types = require('./lib/type-registry');
const { NotFoundError } = require('../../core/errors/errors');

const PERIOD_MS = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 };
const LEGACY_CHANNEL_KEYS = { email: 'email', sms: 'sms', push: 'push', in_app: 'inApp' };

const createNotificationService = (deps) => {
  const { models, notificationRepository } = deps;
  const legacy = createLegacyNotificationService(deps);
  const core = getNotificationCore({ models });
  const repo = notificationRepository;
  core.start();

  return {
    ...legacy,

    core,
    start: () => core.start(),
    stop: () => core.stop(),

    // ---- notify (the one entry point other code should call) ----
    notify: (args) => core.notify(args),

    // Persists a notification and pushes it in real time (replaces the legacy publish-only version)
    async sendInAppNotification(userId, type, message, data = {}) {
      const result = await core.notify({
        userId, type: types.getType(type) ? type : 'system-message', channels: ['in_app'],
        data: { ...data, title: data.title || type, message }
      });
      return result.notifications[0] || null;
    },

    async getNotificationStats(userId, period = '7d') {
      const since = PERIOD_MS[period] ? new Date(Date.now() - PERIOD_MS[period]) : undefined;
      const stats = await this.getStats({ userId, since });
      const sent = { email: 0, sms: 0, push: 0, inApp: 0 };
      for (const [channel, counts] of Object.entries(stats.deliveries)) {
        if (LEGACY_CHANNEL_KEYS[channel]) sent[LEGACY_CHANNEL_KEYS[channel]] = counts.sent;
      }
      // Only in-app reads are tracked ("opened"); clicks are not tracked
      return { sent, opened: { inApp: stats.read }, clicked: {}, ...stats };
    },

    // ---- inbox ----
    async list(userId, { page = 1, limit = 20, unread = false } = {}) {
      const { rows, count } = await repo.list(userId, { page, limit, unread });
      return { rows: rows.map((r) => r.get({ plain: true })), count };
    },
    unreadCount: (userId) => repo.unreadCount(userId),

    async getNotification(id) {
      const row = await repo.findById(id);
      if (!row) throw new NotFoundError('Notification not found');
      return row.get({ plain: true });
    },

    async markRead(id) {
      await repo.markRead(id, (await this.getNotification(id)).userId);
      return this.getNotification(id);
    },
    markAllRead: (userId) => repo.markAllRead(userId),

    // ---- preferences and devices ----
    getPreferences: (userId) => repo.preferencesFor([userId]).then((all) => all[userId] || []),
    updatePreferences: (userId, items) => repo.upsertPreferences(userId, items),
    registerDevice: (userId, token, platform) => repo.addDevice(userId, token, platform),
    unregisterDevice: (userId, token) => repo.removeDevice(userId, token),

    // ---- admin ----
    sendToUsers({ userIds, title, body, channels, tenantId, priority }) {
      return core.notify({ userIds, type: 'system-message', data: { title, message: body }, channels, tenantId, priority });
    },

    // Real numbers from notification_deliveries: deliveries[channel] = { sent, failed, pending, skipped }
    async getStats({ tenantId, userId, since } = {}) {
      const { rows, total, read } = await repo.stats({ tenantId, userId, since });
      const deliveries = {};
      for (const r of rows) {
        const counts = (deliveries[r.channel] ||= { sent: 0, failed: 0, pending: 0, skipped: 0 });
        counts[r.status] = Number(r.count);
      }
      return { notifications: total, read, unread: total - read, deliveries };
    }
  };
};

module.exports = { createNotificationService };