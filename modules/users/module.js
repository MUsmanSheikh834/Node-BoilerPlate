// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Same DI names, route prefix, Swagger tag, schema ids, table and migration name as the pre-module (src/) layout.
// No publicRoutes: every users route requires a Bearer JWT (self / admin checks live in the mediator).
// The users routes use the auth module's `requireRole` through its facade (require only, no DI dependency).
// transports: gRPC app.UserService and the socket events user:get / user:update / user:delete (phase 5c).
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: 'users',
  dependsOn: [],
  provides: {
    userRepository: { file: './repository.js', factory: 'createUserRepository' },
    userService: { file: './service.js', factory: 'createUserService' },
    userMediator: { file: './mediator.js', factory: 'createUserMediator' }
  },
  routes: { file: './routes.js', prefix: '/api/v1/users', meta: { tag: 'users', description: 'User operations' } },
  publicRoutes: [],
  migrations: './migrations',
  models: './models',
  transports: { grpc: './grpc.js', socket: './socket.js' }
};
