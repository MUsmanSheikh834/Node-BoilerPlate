// LEGACY: moved to modules/*/{grpc,socket,mqtt}.js (phase 5c); kept so existing requires keep working
// Aggregator: rebuilds the old combined handler object (handleSubscribe, handleCreateUser, ...) from core and the
// module files. Nothing loads this file any more: core/transports/socketio/server.js takes the events from the module list.
const { createCoreSocketHandlers } = require('../../../core/transports/socketio/core-handlers');
const authSocket = require('../../../modules/auth/socket');
const usersSocket = require('../../../modules/users/socket');
const ordersSocket = require('../../../modules/orders/socket');
const notificationsSocket = require('../../../modules/notifications/socket');

const createHandlers = (io, container) => {
  const core = createCoreSocketHandlers(io, container);
  const shared = { handleDisconnect: core.handleDisconnect };
  return Object.assign(
    {},
    core,
    ...[authSocket, usersSocket, ordersSocket, notificationsSocket].map((create) => create(io, container, shared).handlers)
  );
};

module.exports = { createHandlers };
