// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Same DI names, route prefix, Swagger tag, schema ids, table and migration name as the pre-module (src/) layout.
// No publicRoutes: every orders route requires a Bearer JWT (owner / admin checks live in the mediator).
// dependsOn: users (userRepository, FK/association to users.id), auth (requireRole through its facade, a require),
// products (productRepository: pricing and stock), payments (paymentStrategy: pay / refund). None of these depends
// on orders, so there is no cycle. notifications is NOT listed: it subscribes to the order.* events by name only.
// transports: gRPC app.OrderService, socket order:* and /tracking track:order, MQTT orders/+/updates (phase 5c).
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: 'orders',
  dependsOn: ['users', 'auth', 'products', 'payments'],
  provides: {
    orderRepository: { file: './repository.js', factory: 'createOrderRepository' },
    orderService: { file: './service.js', factory: 'createOrderService' },
    orderMediator: { file: './mediator.js', factory: 'createOrderMediator' }
  },
  routes: { file: './routes.js', prefix: '/api/v1/orders', meta: { tag: 'orders', description: 'Order operations' } },
  publicRoutes: [],
  migrations: './migrations',
  models: './models',
  transports: { grpc: './grpc.js', socket: './socket.js', mqtt: './mqtt.js' }
};
