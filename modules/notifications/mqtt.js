// MQTT handlers of the notifications module (`alerts/+`: store the alert, then notify by level), moved verbatim from
// src/edge/mqtt/handlers.js (phase 5c; `this.storeAlert` became a direct call to the shared alert store in core).
// MQTT is a trusted system path, so it calls the notification service directly (AGENTS.md section 1).
// Loaded by core/transports/mqtt/client.js through the manifest (`transports.mqtt`).
const { logger } = require('../../core/logger/logger');
const { publishToRabbit } = require('../../core/config/queue');
const { parseJsonObject } = require('../../core/transports/mqtt/helpers');
const { storeAlert } = require('../../core/transports/mqtt/alerts');

const ALERT_LEVELS = ['critical', 'warning', 'info'];

const createMqttHandlers = (container, { clientId } = {}) => {
  const handlers = {
    async handleAlertMessage(topic, payload) {
      try {
        if (!payload) return;
        const topicParts = topic.split('/');
        const alertLevel = topicParts[1];
        if (!ALERT_LEVELS.includes(alertLevel)) {
          logger.warn({ topic }, 'Ignoring MQTT alert with unknown level');
          return;
        }
        const data = parseJsonObject(payload);

        // Ignore our own mqttPublisher.publishAlert echoes
        if (clientId && data.source === clientId) return;

        // Store alert
        await storeAlert(alertLevel, data);

        // Process based on alert level
        switch (alertLevel) {
          case 'critical':
            await this.processCriticalAlert(data);
            break;
          case 'warning':
            await this.processWarningAlert(data);
            break;
          case 'info':
            await this.processInfoAlert(data);
            break;
        }

        logger.info({ level: alertLevel, type: data.type }, 'Alert received');
      } catch (error) {
        logger.error({ err: error, topic }, 'Alert message handling error');
      }
    },

    async processCriticalAlert(alert) {
      // Send immediate notifications
      const notificationService = container.resolve('notificationService');
      const message = String(alert.message ?? '').slice(0, 500);

      // Notify admins
      await notificationService.sendPushNotification(
        'admin-group',
        'Critical Alert',
        message,
        { alertId: alert.id }
      );

      // Send SMS to on-call
      if (process.env.ON_CALL_PHONE) {
        await notificationService.sendSMS(
          process.env.ON_CALL_PHONE,
          `CRITICAL: ${message}`
        );
      } else {
        logger.warn('ON_CALL_PHONE is not set; skipping on-call SMS for critical alert');
      }

      // Create incident
      await publishToRabbit('events', 'incident.create', {
        severity: 'critical',
        alert,
        timestamp: new Date()
      });
    },

    async processWarningAlert(alert) {
      // Send notifications to relevant teams
      await publishToRabbit('events', 'notification.send', {
        type: 'warning-alert',
        recipients: ['ops-team'],
        data: alert
      });
    },

    async processInfoAlert(alert) {
      // Log and store for dashboard
      logger.info({ alert }, 'Info alert');
    }
  };
  return {
    handlers,
    routes: [
      {
        topics: ['alerts/+'],
        qos: 1,
        match: (topic) => topic.startsWith('alerts/'),
        handle: (topic, payload) => handlers.handleAlertMessage(topic, payload)
      }
    ]
  };
};

module.exports = createMqttHandlers;
