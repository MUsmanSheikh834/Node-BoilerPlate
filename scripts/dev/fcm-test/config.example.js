// Copy to config.js (gitignored) and fill in your Firebase WEB app config.
// These are the public web values (Firebase console > Project settings > Your apps > Web app),
// NOT the service account. The VAPID key is under Cloud Messaging > Web Push certificates.
// The backend needs the service account separately via FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY.
self.FCM_TEST_CONFIG = {
  apiBase: 'http://localhost:7000',
  vapidKey: '',
  firebase: {
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: ''
  }
};
