// MQTT handlers that are transport / system plumbing, not domain code, so they stay in core (phase 5c): device
// telemetry and status (`devices/+/...`), the service health topic (`system/health`) and broker stats (`$SYS/...`).
// Moved verbatim from src/edge/mqtt/handlers.js (`this.createAlert` became a direct call to ./alerts).
const { logger } = require('../../logger/logger');
const { publishToRabbit, publishToKafka } = require('../../config/queue');
const { metrics } = require('../../monitoring/prometheus');
const { ID_PATTERN, parseJsonObject } = require('./helpers');
const { createAlert } = require('./alerts');

// Device telemetry/status rely on broker ACLs only (device credentials / topic permissions).
const createCoreMqttHandlers = (container, { clientId } = {}) => {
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
      const { cache } = require('../../config/cache');
      const telemetryKey = `device:${deviceId}:telemetry`;
      
      await cache.set(telemetryKey, data, 300); // 5 minutes

      // Check for anomalies
      if (Number(data.temperature) > 50 || Number(data.humidity) > 90) {
        await createAlert('warning', {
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
      const { cache } = require('../../config/cache');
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
          await createAlert('info', {
            type: 'device_offline',
            deviceId,
            message: `Device ${deviceId} went offline`
          });
        }
      }

      logger.debug({ deviceId, online: Boolean(data.online) }, 'Device status updated');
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
        const { cache } = require('../../config/cache');

        // Store health data
        await cache.set(
          `health:${data.clientId}`,
          data,
          60 // 1 minute
        );

        // Check for unhealthy services
        if (data.status !== 'healthy') {
          await createAlert('warning', {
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

  };
};

module.exports = { createCoreMqttHandlers };
