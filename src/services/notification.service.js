const { publishToRabbit, publishToKafka } = require('../config/queue.config');
const { logger } = require('../utils/logger');
const { ValidationError } = require('../utils/errors');

const createNotificationService = ({ notificationStrategy }) => {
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

    async getNotificationStats(userId, period = '7d') {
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

module.exports = { createNotificationService };