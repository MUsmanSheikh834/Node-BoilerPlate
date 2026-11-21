// RabbitMQ adapter for dispatch messages ({ deliveryId }). Wraps src/config/queue.config.js so the core stays testable.
const QUEUE = 'notifications.dispatch';
const ROUTING_KEY = 'notifications.dispatch'; // deliberately not 'notification.*' (that queue has no consumer)

const createRabbitQueue = () => {
  const queueConfig = () => require('../config/queue.config');
  return {
    queue: QUEUE,
    async publish(message) {
      return queueConfig().publishToRabbit('events', ROUTING_KEY, message);
    },
    // Asserts the queue and starts consuming; throws when RabbitMQ is not connected (the caller retries later)
    async consume(handler) {
      const config = queueConfig();
      const channel = config.getRabbitChannel();
      if (!channel) throw new Error('RabbitMQ channel is not available');
      await channel.assertQueue(QUEUE, {
        durable: true,
        arguments: { 'x-dead-letter-exchange': 'dlx', 'x-message-ttl': 3600000 }
      });
      await channel.bindQueue(QUEUE, 'events', ROUTING_KEY);
      await config.consumeFromRabbit(QUEUE, handler);
    }
  };
};

module.exports = { createRabbitQueue, QUEUE, ROUTING_KEY };
