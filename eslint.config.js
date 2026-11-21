const js = require('@eslint/js');
const globals = require('globals');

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
      'no-unused-vars': 'warn'
    }
  },
  // Module boundaries, WARN mode (phase 2b). Core ESLint rules and eslint-plugin-import's path rules work on
  // import statements or the raw string, so these use no-restricted-syntax on require('...') calls (verified to fire
  // on require). They match the literal path text; __tests__/architecture/boundaries.test.js resolves real paths
  // and is the authoritative check (it also covers the module facade rule between siblings and cycles).
  // core -> src transport handlers (core/transports/*) are a documented exception and are not restricted here.
  {
    files: ['core/**/*.js'],
    rules: {
      'no-restricted-syntax': ['warn',
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)modules(\\/|$)/]", message: 'core/ must not require modules/ (core is the kernel)' },
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)app\\//]", message: 'core/ must not require app/ (composition root)' }
      ]
    }
  },
  {
    files: ['modules/**/*.js'],
    rules: {
      'no-restricted-syntax': ['warn',
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)app\\//]", message: 'modules/ must not require app/' },
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)modules\\/[^/]+\\/(?!index(\\.js)?$)/]", message: 'require another module only through its index.js facade' }
      ]
    }
  },
  {
    // Moved modules (phase 3a audit, 3b products, 4a notifications, 4b payments, 5a users + auth, 5b orders): no require of src/ (boundaries.test.js enforces it on resolved paths)
    files: ['modules/audit/**/*.js', 'modules/products/**/*.js', 'modules/notifications/**/*.js', 'modules/payments/**/*.js', 'modules/users/**/*.js', 'modules/auth/**/*.js', 'modules/orders/**/*.js'],
    rules: {
      'no-restricted-syntax': ['warn',
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)app\\//]", message: 'modules/ must not require app/' },
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)modules\\/[^/]+\\/(?!index(\\.js)?$)/]", message: 'require another module only through its index.js facade' },
        { selector: "CallExpression[callee.name='require'][arguments.0.value=/(^|\\/)src\\//]", message: 'a moved module must not require src/ (use core/ or lib/)' }
      ]
    }
  },
  {
    // Browser-side files of the FCM test page (page config + service worker)
    files: ['scripts/dev/fcm-test/config*.js', 'scripts/dev/fcm-test/firebase-messaging-sw.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.serviceworker }
    }
  }
];
