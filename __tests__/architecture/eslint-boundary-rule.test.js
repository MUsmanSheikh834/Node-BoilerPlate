// The ESLint rule behind "core/ must not require modules/": it must flag paths that resolve to the root modules/
// folder and must NOT flag core/modules/ (core's own module resolver), however the path is spelled.
const path = require('path');
const { RuleTester } = require('eslint');
const rule = require('../../scripts/eslint-rules/no-require-root-area');

const ROOT = path.join(__dirname, '..', '..');
const f = (rel) => path.join(ROOT, rel);
const opts = [{ area: 'modules' }];

new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs' } }).run('no-require-root-area', rule, {
  valid: [
    { code: "require('../modules/modules')", filename: f('core/di/loader.js'), options: opts },
    { code: "require('../../modules/modules')", filename: f('core/transports/grpc/server.js'), options: opts },
    { code: "require('./modules')", filename: f('core/modules/shim.js'), options: opts },
    { code: "require('express')", filename: f('core/di/loader.js'), options: opts },
    { code: "require('../logger/logger')", filename: f('core/di/loader.js'), options: opts }
  ],
  invalid: [
    { code: "require('../../modules/registry')", filename: f('core/modules/modules.js'), options: opts, errors: 1 },
    { code: "require('../../modules/orders/index')", filename: f('core/di/loader.js'), options: opts, errors: 1 },
    { code: "require('../modules/orders')", filename: f('core/x.js'), options: opts, errors: 1 },
    { code: "require('../../../modules/orders')", filename: f('core/transports/grpc/server.js'), options: opts, errors: 1 }
  ]
});
