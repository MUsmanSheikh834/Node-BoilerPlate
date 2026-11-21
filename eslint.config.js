const js = require('@eslint/js');
const globals = require('globals');
const noRequireRootArea = require('./scripts/eslint-rules/no-require-root-area');

module.exports = [
  { ignores: ['node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node, ...globals.jest }
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }]
    }
  },
  // scripts/scan-agents.js is off limits for edits (hook-owned); its one unused const (CONF) is exempted here instead.
  { files: ['scripts/scan-agents.js'], rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^(_|CONF$)' }] } },
  // Module boundaries, ERROR level (phase 6; WARN until then). Core ESLint rules and eslint-plugin-import's path rules work on
  // import statements or the raw string, so these use no-restricted-syntax on require('...') calls (verified to fire
  // on require). They match the literal path text; __tests__/architecture/boundaries.test.js resolves real paths
  // and is the authoritative check (it also covers the module facade rule between siblings and cycles).
  // core -> src has no exception since phase 5c (boundaries.test.js enforces it).
  {
    files: ['core/**/*.js'],
    plugins: { boundaries: { rules: { 'no-require-root-area': noRequireRootArea } } },
    rules: {
      // Resolved-path check: core/modules/modules.js is core's own file and is allowed; only the root modules/ is banned.
      'boundaries/no-require-root-area': ['error', { area: 'modules' }],
      // LEGACY: regex version of the modules/ ban, replaced by the resolved-path rule above (it falsely flagged core/modules/): { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)modules(\\/|$)/]", message: 'core/ must not require modules/ (core is the kernel)' }
      'no-restricted-syntax': ['error',
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)app\\//]", message: 'core/ must not require app/ (composition root)' }
      ]
    }
  },
  {
    // Every module (phase 6: all domains moved): no app/, siblings only via index.js, and no src/ (use core/ or lib/).
    // boundaries.test.js enforces the same on resolved paths for every module in modules/registry.js.
    files: ['modules/**/*.js'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)app\\//]", message: 'modules/ must not require app/' },
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)modules\\/[^/]+\\/(?!index(\\.js)?$)/]", message: 'require another module only through its index.js facade' },
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)src\\//]", message: 'a module must not require src/ (use core/ or lib/)' }
      ]
    }
  },
  // LEGACY: per-module globs of the moved-modules rule (phases 3a-5b), superseded by modules/**/*.js above:
  // files: ['modules/audit/**/*.js', 'modules/products/**/*.js', 'modules/notifications/**/*.js', 'modules/payments/**/*.js', 'modules/users/**/*.js', 'modules/auth/**/*.js', 'modules/orders/**/*.js']
  {
    // Browser-side files of the FCM test page (page config + service worker)
    files: ['scripts/dev/fcm-test/config*.js', 'scripts/dev/fcm-test/firebase-messaging-sw.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.serviceworker }
    }
  }
];
