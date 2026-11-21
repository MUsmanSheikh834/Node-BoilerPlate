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
  {
    // Browser-side files of the FCM test page (page config + service worker)
    files: ['scripts/dev/fcm-test/config*.js', 'scripts/dev/fcm-test/firebase-messaging-sw.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.serviceworker }
    }
  }
];
