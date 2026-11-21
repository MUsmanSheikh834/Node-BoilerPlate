/**
 * Composition root: the ordered list of ENABLED module names. A name here must have a folder
 * `modules/<name>/` with a `module.js` manifest (spec: types/contracts.d.ts, `ModuleManifest`).
 *
 * Add a module: `npm run gen:module <kebab-name>` (it inserts the name below), or add the name by hand.
 * Order is the tie-break for the loader; `dependsOn` in the manifests decides the real load order.
 * Keep the array literal one-name-per-line: the generator patches it and aborts on any other shape.
 */
const modules = [
  'users',
  'auth',
  'audit',
  'products',
  'notifications',
  'payments',
  'orders',
];

module.exports = modules;
