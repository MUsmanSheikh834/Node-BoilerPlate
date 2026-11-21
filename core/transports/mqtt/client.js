const fs = require('fs');
const mqtt = require('mqtt');
const { logger } = require('../../logger/logger');
const { getTransportHandlers } = require('../../modules/modules');
const { createCoreMqttHandlers } = require('./core-handlers');

const startMqttClient = async (container) => {
  const brokerUrl = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';
  const clientId = process.env.MQTT_CLIENT_ID || `app-${process.pid}`;

  const options = {
    clientId,
    clean: true,
    connectTimeout: 4000,
    username: process.env.MQTT_USERNAME,
    password: process.env.MQTT_PASSWORD,
    reconnectPeriod: 1000,
    will: {
      topic: 'app/status',
      payload: JSON.stringify({
        clientId,
        status: 'offline',
        timestamp: new Date()
      }),
      qos: 1,
      retain: true
    }
  };

  // TLS: use an mqtts:// (or wss://) MQTT_BROKER_URL; optional CA / client certificate files via env
  if (process.env.MQTT_CA_FILE) options.ca = fs.readFileSync(process.env.MQTT_CA_FILE);
  if (process.env.MQTT_CERT_FILE) options.cert = fs.readFileSync(process.env.MQTT_CERT_FILE);
  if (process.env.MQTT_KEY_FILE) options.key = fs.readFileSync(process.env.MQTT_KEY_FILE);
  // Certificate verification stays on unless explicitly disabled (never in production)
  if (process.env.MQTT_REJECT_UNAUTHORIZED === 'false' && process.env.NODE_ENV !== 'production') {
    options.rejectUnauthorized = false;
  }

  if (!process.env.MQTT_SERVICE_TOKEN) {
    logger.warn('MQTT_SERVICE_TOKEN is not set: order status updates received over MQTT will be rejected');
  }

  const client = mqtt.connect(brokerUrl, options);
  // Routes: core plumbing (devices, system health, broker stats) plus the ones the enabled modules own
  // (manifest `transports.mqtt`: orders/+/updates, alerts/+). A route is { topics, qos?, match, handle }.
  const handlers = createCoreMqttHandlers(container, { clientId });
  const routes = [
    { topics: ['devices/+/telemetry', 'devices/+/status', 'devices/+/commands'], match: (topic) => topic.startsWith('devices/'), handle: (topic, payload) => handlers.handleDeviceMessage(topic, payload) },
    { topics: ['system/health'], match: (topic) => topic === 'system/health', handle: (topic, payload) => handlers.handleHealthMessage(topic, payload) },
    { topics: ['$SYS/broker/clients/connected'], match: (topic) => topic.startsWith('$SYS/'), handle: (topic, payload) => handlers.handleSystemMessage(topic, payload) }
  ];
  for (const { factory } of getTransportHandlers('mqtt')) routes.push(...factory(container, { clientId }).routes);

  // Connection event handlers
  client.on('connect', () => {
    logger.info({ clientId, broker: brokerUrl }, 'MQTT client connected');

    // Publish online status
    client.publish('app/status', JSON.stringify({
      clientId,
      status: 'online',
      timestamp: new Date()
    }), { qos: 1, retain: true });

    // Subscribe to topics
    const subscriptions = routes.flatMap((route) => route.topics.map((topic) => ({ topic, qos: route.qos ?? 1 })));

    subscriptions.forEach(({ topic, qos }) => {
      client.subscribe(topic, { qos }, (err) => {
        if (err) {
          logger.error({ err, topic }, 'Failed to subscribe to MQTT topic');
        } else {
          logger.debug({ topic }, 'Subscribed to MQTT topic');
        }
      });
    });
  });

  client.on('message', async (topic, message) => {
    try {
      const payload = message.toString();
      logger.debug({ topic, size: payload.length }, 'MQTT message received');

      // Route messages based on topic
      const route = routes.find((r) => r.match(topic));
      if (route) await route.handle(topic, payload);
    } catch (error) {
      logger.error({ err: error, topic }, 'MQTT message handling error');
    }
  });

  client.on('error', (error) => {
    logger.error({ err: error }, 'MQTT client error');
  });

  client.on('offline', () => {
    logger.warn('MQTT client is offline');
  });

  client.on('reconnect', () => {
    logger.info('MQTT client reconnecting...');
  });

  client.on('close', () => {
    logger.info('MQTT client connection closed');
  });

  // Publish helper functions
  const mqttPublisher = {
    async publishDeviceCommand(deviceId, command) {
      const topic = `devices/${deviceId}/commands`;
      const payload = JSON.stringify({
        command,
        timestamp: new Date(),
        source: clientId
      });

      return new Promise((resolve, reject) => {
        client.publish(topic, payload, { qos: 1 }, (err) => {
          if (err) {
            logger.error({ err, topic }, 'Failed to publish device command');
            reject(err);
          } else {
            logger.debug({ topic }, 'Device command published');
            resolve();
          }
        });
      });
    },

    async publishOrderUpdate(orderId, update) {
      const topic = `orders/${orderId}/updates`;
      const payload = JSON.stringify({
        ...update,
        timestamp: new Date(),
        source: clientId
      });

      return new Promise((resolve, reject) => {
        client.publish(topic, payload, { qos: 2 }, (err) => {
          if (err) {
            logger.error({ err, topic }, 'Failed to publish order update');
            reject(err);
          } else {
            logger.debug({ topic }, 'Order update published');
            resolve();
          }
        });
      });
    },

    async publishAlert(level, alert) {
      const topic = `alerts/${level}`;
      const payload = JSON.stringify({
        ...alert,
        timestamp: new Date(),
        source: clientId
      });

      return new Promise((resolve, reject) => {
        client.publish(topic, payload, { qos: 1, retain: true }, (err) => {
          if (err) {
            logger.error({ err, topic }, 'Failed to publish alert');
            reject(err);
          } else {
            logger.debug({ topic }, 'Alert published');
            resolve();
          }
        });
      });
    },

    async publishMetrics(metrics) {
      const topic = 'system/metrics';
      const payload = JSON.stringify({
        ...metrics,
        timestamp: new Date(),
        clientId
      });

      return new Promise((resolve, reject) => {
        client.publish(topic, payload, { qos: 0 }, (err) => {
          if (err) {
            logger.error({ err, topic }, 'Failed to publish metrics');
            reject(err);
          } else {
            resolve();
          }
        });
      });
    }
  };

  // Attach publisher to container
  container.register('mqttPublisher', mqttPublisher);

  // Periodic health check
  const healthTimer = setInterval(() => {
    if (client.connected) {
      const health = {
        clientId,
        status: 'healthy',
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        timestamp: new Date()
      };

      client.publish('system/health', JSON.stringify(health), { qos: 0 });
    }
  }, 30000); // Every 30 seconds
  healthTimer.unref();
  client.on('end', () => clearInterval(healthTimer));

  return client;
};

module.exports = { startMqttClient };