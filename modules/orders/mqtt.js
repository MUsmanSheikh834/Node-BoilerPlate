// MQTT handler of the orders module (`orders/+/updates`), moved verbatim from src/edge/mqtt/handlers.js (phase 5c).
// MQTT is a trusted system path, so it calls the order service directly (AGENTS.md section 1).
// Order status updates change business state, so they are NOT accepted from anyone who can publish to the broker.
// Publishers must include the shared credential MQTT_SERVICE_TOKEN as `token` in the payload (fail-closed when the
// env var is unset). Defence in depth: also restrict who may publish orders/+/updates with broker ACLs.
// Loaded by core/transports/mqtt/client.js through the manifest (`transports.mqtt`).
const { logger } = require('../../core/logger/logger');
const { ID_PATTERN, parseJsonObject, tokenMatches } = require('../../core/transports/mqtt/helpers');

const ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'];

const createMqttHandlers = (container, { clientId } = {}) => {
  const handlers = {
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
        const { getRedis } = require('../../core/config/cache');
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

  };
  return {
    handlers,
    routes: [
      {
        topics: ['orders/+/updates'],
        qos: 1,
        match: (topic) => topic.startsWith('orders/'),
        handle: (topic, payload) => handlers.handleOrderMessage(topic, payload)
      }
    ]
  };
};

module.exports = createMqttHandlers;
