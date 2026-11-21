// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Stateless gateway module: no routes, models, migrations or schemas (payment state is columns on orders).
// Same DI name as the pre-module (src/) layout. PAYMENT_SIMULATION semantics unchanged (501 unless 'true').
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: 'payments',
  dependsOn: [],
  provides: {
    paymentStrategy: { file: './strategy.js', factory: 'createPaymentStrategy' }
  },
  publicRoutes: []
};
