// LEGACY: moved to modules/*/{grpc,socket,mqtt}.js (phase 5c); kept so existing requires keep working
// Aggregator: rebuilds the old combined handler map { Login, Register, GetUser, ... } from the module files.
// Nothing loads this file any more: core/transports/grpc/server.js takes the handlers from the module list.
const authGrpc = require('../../../modules/auth/grpc');
const usersGrpc = require('../../../modules/users/grpc');
const ordersGrpc = require('../../../modules/orders/grpc');

const createGrpcHandlers = (container, jwt) =>
  Object.assign({}, ...[authGrpc, usersGrpc, ordersGrpc]
    .flatMap((create) => create(container, jwt))
    .map(({ handlers }) => handlers));

module.exports = createGrpcHandlers;
