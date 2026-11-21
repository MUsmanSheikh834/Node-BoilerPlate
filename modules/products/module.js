// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Same DI names, route prefix, Swagger tag, schema ids and migration name as the pre-module (src/) layout.
// No publicRoutes: every products route requires a Bearer JWT (writes are admin-only, enforced in the mediator).
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: 'products',
  dependsOn: [],
  provides: {
    productRepository: { file: './repository.js', factory: 'createProductRepository' },
    productService: { file: './service.js', factory: 'createProductService' },
    productMediator: { file: './mediator.js', factory: 'createProductMediator' }
  },
  routes: { file: './routes.js', prefix: '/api/v1/products', meta: { tag: 'products', description: 'Product operations' } },
  publicRoutes: [],
  migrations: './migrations',
  models: './models'
};
