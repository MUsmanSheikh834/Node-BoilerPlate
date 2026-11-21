// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Same DI names, route prefix, Swagger tag, schema ids, tables and migration name as the pre-module (src/) layout.
// The 'notifications' config (getNotificationConfig) is still registered by the loader from the LEGACY shim src/config/notifications.config.js.
// Notification types and providers are auto-discovered from ./types/*.js and ./providers/*.js (lib/wiring.js).
// No publicRoutes: every notifications route requires a Bearer JWT; owner/admin checks live in the mediator.
const { subscribeOrderEvents } = require('./events');

// transports: socket /notifications events and MQTT alerts/+ (phase 5c). The in-app notification:new broadcast stays core plumbing.
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: 'notifications',
  dependsOn: [],
  provides: {
    notificationStrategy: { file: './strategy.js', factory: 'createNotificationStrategy' },
    notificationRepository: { file: './repository.js', factory: 'createNotificationRepository' },
    notificationService: { file: './service.js', factory: 'createNotificationService' },
    notificationMediator: { file: './mediator.js', factory: 'createNotificationMediator' }
  },
  routes: { file: './routes.js', prefix: '/api/v1/notifications', meta: { tag: 'notifications', description: 'Notification inbox, preferences and admin tools' } },
  publicRoutes: [],
  migrations: './migrations',
  models: './models',
  // orders emits order.* after commit (phase 4a); the owner is notified exactly as the old direct calls did
  subscribe: (events, container) => { subscribeOrderEvents(events, container); },
  transports: { socket: './socket.js', mqtt: './mqtt.js' }
};
