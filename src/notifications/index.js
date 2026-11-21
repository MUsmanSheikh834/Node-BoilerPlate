// Wires the notification core once per process: config + provider registry + type registry + repository + RabbitMQ.
// Used by the strategy and the service (both are built before/after each other by the DI loader, so they share this).
const { logger } = require('../utils/logger');
const { getNotificationConfig } = require('../config/notifications.config');
const { createNotificationRepository } = require('../repositories/notification.repository');
const { createNotificationCore } = require('./notification.core');
const { createRabbitQueue } = require('./notification.queue');
const registry = require('./notification.providers');
const types = require('./notification.types');

let discovered = false;
let instance = null;

const discover = () => {
  if (discovered) return;
  discovered = true;
  registry.discoverProviders(undefined, (err, file) => logger.error({ err, file }, 'Notification provider failed to load'));
  types.discoverTypes(undefined, (err, file) => logger.error({ err, file }, 'Notification type file failed to load'));
};

const getNotificationCore = ({ models }) => {
  if (!instance) {
    discover();
    instance = createNotificationCore({
      repository: createNotificationRepository({ models }),
      config: getNotificationConfig(),
      registry,
      types,
      logger,
      queue: createRabbitQueue()
    });
  }
  return instance;
};

module.exports = { getNotificationCore, registerProvider: registry.registerProvider, registerType: types.registerType, registry, types, discover };
