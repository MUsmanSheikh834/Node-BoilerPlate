const { logger } = require('../../utils/logger');
const { publishToRabbit, publishToKafka } = require('../../config/queue.config');
const { metrics } = require('../../monitoring/prometheus');
const crypto = require('crypto');

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ALERT_LEVELS = ['critical', 'warning', 'info'];
const ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'];

// Payloads must be a JSON object; empty payloads (e.g. clearing a retained message) are ignored by callers
const parseJsonObject = (payload) => {
  const data = JSON.parse(payload);
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('MQTT payload must be a JSON object');
  }
  return data;
};

// Constant-time comparison of the shared service credential
const tokenMatches = (provided, expected) => {
  if (typeof provided !== 'string' || !expected) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
};

// Order status updates change business state, so they are NOT accepted from anyone who can publish to the broker.
// Publishers must include the shared credential MQTT_SERVICE_TOKEN as `token` in the payload (fail-closed when the
// env var is unset). Defence in depth: also restrict who may publish orders/+/updates with broker ACLs.
// Device telemetry/status and alerts rely on broker ACLs only (device credentials / topic permissions).
const createMqttHandlers = (container, { clientId } = {}) => {
  return {
    async handleDeviceMessage(topic, payload) {
      try {
        if (!payload) return;
        const topicParts = topic.split('/');
        const deviceId = topicParts[1];
        const messageType = topicParts[2];
        if (!ID_PATTERN.test(deviceId || '')) {
          logger.warn({ topic }, 'Ignoring MQTT device message with invalid device id');
          return;
        }
        const data = parseJsonObject(payload);

        switch (messageType) {
          case 'telemetry':
            await this.processTelemetry(deviceId, data);
            break;

          case 'status':
            await this.processDeviceStatus(deviceId, data);
            break;

          case 'commands':
            // Commands are outbound only
            break;

          default:
            logger.warn({ messageType }, 'Unknown device message type');
        }
      } catch (error) {
        logger.error({ err: error, topic }, 'Device message handling error');
      }
    },

    async processTelemetry(deviceId, data) {
      // Store telemetry data
      const { cache } = require('../../config/cache.config');
      const telemetryKey = `device:${deviceId}:telemetry`;
      
      await cache.set(telemetryKey, data, 300); // 5 minutes

      // Check for anomalies
      if (Number(data.temperature) > 50 || Number(data.humidity) > 90) {
        await this.createAlert('warning', {
          type: 'telemetry_anomaly',
          deviceId,
          data,
          message: 'Abnormal telemetry values detected'
        });
      }

      // Publish to analytics pipeline
      await publishToKafka('device-telemetry', {
        deviceId,
        telemetry: data,
        timestamp: new Date()
      });

      // Update metrics
      if (Number.isFinite(data.temperature)) {
        metrics.recordBusinessMetric('deviceTemperature', data.temperature, { deviceId });
      }

      logger.debug({ deviceId }, 'Telemetry processed');
    },

    async processDeviceStatus(deviceId, data) {
      const { cache } = require('../../config/cache.config');
      const statusKey = `device:${deviceId}:status`;
      
      // Get previous status
      const previousStatus = await cache.get(statusKey);
      
      // Store new status
      await cache.set(statusKey, data, 3600); // 1 hour

      // Check for status changes
      if (typeof data.online === 'boolean' && previousStatus && previousStatus.online !== data.online) {
        await publishToRabbit('events', 'device.status-changed', {
          deviceId,
          previousStatus: previousStatus.online,
          currentStatus: data.online,
          timestamp: new Date()
        });

        if (!data.online) {
          await this.createAlert('info', {
            type: 'device_offline',
            deviceId,
            message: `Device ${deviceId} went offline`
          });
        }
      }

      logger.debug({ deviceId, online: Boolean(data.online) }, 'Device status updated');
    },

    async handleOrderMessage(topic, payload) {
      try {
        if (!payload) return;
        const topicParts = topic.split('/');
        const orderId = topicParts[1];
        const { token, ...data } = parseJsonObject(payload);

        // LEGACY (old code): Validate order exists
        // Ignore our own mqttPublisher.publishOrderUpdate echoes
        if (clientId && data.source === clientId) return;

        // Authorization: shared service credential (see note above createMqttHandlers)
        if (!tokenMatches(token, process.env.MQTT_SERVICE_TOKEN)) {
          logger.warn({ topic }, 'Rejected unauthorized MQTT order update');
          return;
        }

        // Process order update
        if (!ID_PATTERN.test(orderId || '')) {
          logger.warn({ topic }, 'Ignoring MQTT order update with invalid order id');
          return;
        }
        if (!data.status) return;
        if (!ORDER_STATUSES.includes(data.status)) {
          logger.warn({ orderId, status: data.status }, 'Ignoring MQTT order update with invalid status');
          return;
        }

        const orderService = container.resolve('orderService');

        // Process order update (getOrderById / updateOrderStatus throw NotFoundError for unknown orders)
        const order = await orderService.getOrderById(orderId);

        await orderService.updateOrderStatus(orderId, data.status, {
          ...(data.metadata && typeof data.metadata === 'object' ? data.metadata : {}),
          source: 'mqtt'
        });

        // Notify via WebSocket
        const { getRedis } = require('../../config/cache.config');
        const publisher = getRedis();

        await publisher.publish('socket:broadcast', JSON.stringify({
          type: 'order:status-changed',
          userId: order.userId,
          trackingNumber: order.trackingNumber,
          payload: {
            orderId: order.id,
            status: data.status,
            updatedAt: new Date()
          }
        }));

        logger.info({ orderId, status: data.status }, 'Order updated via MQTT');
      } catch (error) {
        logger.error({ err: error, topic }, 'Order message handling error');
      }
    },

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
        await this.storeAlert(alertLevel, data);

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

    async handleHealthMessage(topic, payload) {
      try {
        if (!payload) return;
        const data = parseJsonObject(payload);
        if (typeof data.clientId !== 'string' || !ID_PATTERN.test(data.clientId)) {
          logger.warn({ topic }, 'Ignoring MQTT health message with invalid clientId');
          return;
        }
        // Our own periodic health publish is echoed back by the broker
        if (clientId && data.clientId === clientId) return;
        const { cache } = require('../../config/cache.config');

        // Store health data
        await cache.set(
          `health:${data.clientId}`,
          data,
          60 // 1 minute
        );

        // Check for unhealthy services
        if (data.status !== 'healthy') {
          await this.createAlert('warning', {
            type: 'service_unhealthy',
            service: data.clientId,
            status: data.status,
            message: `Service ${data.clientId} reported unhealthy status`
          });
        }

        logger.debug({ clientId: data.clientId, status: data.status }, 'Health update');
      } catch (error) {
        logger.error({ err: error, topic }, 'Health message handling error');
      }
    },

    async handleSystemMessage(topic, payload) {
      try {
        // Handle MQTT broker system messages
        if (topic === '$SYS/broker/clients/connected') {
          const connectedClients = parseInt(payload, 10);
          if (Number.isNaN(connectedClients)) return;
          metrics.setActiveConnections(connectedClients);
          logger.debug({ connectedClients }, 'Connected MQTT clients');
        }
      } catch (error) {
        logger.error({ err: error, topic }, 'System message handling error');
      }
    },

    async createAlert(level, alertData) {
      const alert = {
        id: `alert_${crypto.randomUUID()}`,
        level,
        ...alertData,
        createdAt: new Date()
      };

      // Store alert
      await this.storeAlert(level, alert);

      // Publish to notification system
      await publishToRabbit('events', 'alert.created', alert);

      return alert;
    },

    async storeAlert(level, alert) {
      const { cache } = require('../../config/cache.config');
      const key = `alerts:${level}:${alert.id || crypto.randomUUID()}`;
      
      await cache.set(key, alert, 86400); // 24 hours

      // Add to alert list
      const listKey = `alerts:${level}:list`;
      const alertList = await cache.get(listKey) || [];
      alertList.unshift(alert);
      
      // Keep only last 100 alerts
      if (alertList.length > 100) {
        alertList.pop();
      }
      
      await cache.set(listKey, alertList, 86400);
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
};

module.exports = { createMqttHandlers };