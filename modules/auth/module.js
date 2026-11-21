// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Same DI names, route prefix, Swagger tag and schema ids as the pre-module (src/) layout. auth owns no table:
// it uses `userRepository` (users module) through DI, so it loads after users.
// publicRoutes: exactly the five URLs that were in the old central PUBLIC_ROUTES of src/hooks/auth.hook.js.
// /api/v1/auth/logout is NOT public (it needs a Bearer JWT). Health, metrics and documentation stay in the hook's kernel list.
// transports: gRPC app.AuthService (Login, Register: public) and the public socket events `login` / `register` (phase 5c).
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: 'auth',
  dependsOn: ['users'],
  provides: {
    authService: { file: './service.js', factory: 'createAuthService' },
    authMediator: { file: './mediator.js', factory: 'createAuthMediator' }
  },
  routes: { file: './routes.js', prefix: '/api/v1/auth', meta: { tag: 'auth', description: 'Authentication' } },
  publicRoutes: [
    '/api/v1/auth/login',
    '/api/v1/auth/register',
    '/api/v1/auth/refresh',
    '/api/v1/auth/forgot-password',
    '/api/v1/auth/reset-password'
  ],
  transports: { grpc: './grpc.js', socket: './socket.js' }
};
