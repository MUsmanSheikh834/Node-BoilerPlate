/* global firebase */
// Service worker for the FCM test page: shows pushes that arrive while the page is in the background.
importScripts('config.js');
importScripts('https://www.gstatic.com/firebasejs/12.7.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.7.0/firebase-messaging-compat.js');

firebase.initializeApp(self.FCM_TEST_CONFIG.firebase);
const messaging = firebase.messaging();

messaging.onBackgroundMessage(async (payload) => {
  // Tell any open test page so the result shows up in its log
  const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  windows.forEach((w) => w.postMessage({ fcmTestBackground: true, payload: { notification: payload.notification, data: payload.data } }));
  // FCM displays messages that carry a `notification` block itself; only data-only messages need showNotification
  if (!payload.notification) {
    self.registration.showNotification(payload.data?.title || 'FCM test', { body: payload.data?.body || '' });
  }
});
