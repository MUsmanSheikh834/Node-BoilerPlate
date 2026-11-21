// LEGACY: moved to modules/*/{grpc,socket,mqtt}.js (phase 5c); kept so existing requires keep working
// Aggregator: rebuilds the old combined handler object (handleDeviceMessage, handleOrderMessage, createAlert, ...)
// from core and the module files. Nothing loads this file any more: core/transports/mqtt/client.js takes the
// routes from the module list.
const { createCoreMqttHandlers } = require('../../../core/transports/mqtt/core-handlers');
const { createAlert, storeAlert } = require('../../../core/transports/mqtt/alerts');
const ordersMqtt = require('../../../modules/orders/mqtt');
const notificationsMqtt = require('../../../modules/notifications/mqtt');

const createMqttHandlers = (container, options = {}) =>
  Object.assign(
    { createAlert, storeAlert },
    createCoreMqttHandlers(container, options),
    ...[ordersMqtt, notificationsMqtt].map((create) => create(container, options).handlers)
  );

module.exports = { createMqttHandlers };
