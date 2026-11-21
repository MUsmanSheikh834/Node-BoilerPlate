// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Same DI names, route prefix, Swagger tag and migration name as the pre-module (src/) layout.
// The 'audit' config (getAuditConfig) is still registered by the loader from the LEGACY shim src/config/audit.config.js.
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: 'audit',
  dependsOn: [],
  provides: {
    auditRepository: { file: './repository.js', factory: 'createAuditRepository' },
    auditService: { file: './service.js', factory: 'createAuditService' },
    auditMediator: { file: './mediator.js', factory: 'createAuditMediator' }
  },
  routes: { file: './routes.js', prefix: '/api/v1/audit', meta: { tag: 'audit', description: 'Audit log (admin only)' } },
  publicRoutes: [],
  migrations: './migrations',
  models: './models'
};
