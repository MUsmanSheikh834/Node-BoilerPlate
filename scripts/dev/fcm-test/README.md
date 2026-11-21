# FCM push test page

End-to-end check of the notification module's `push` channel in a real browser.

1. `cp scripts/dev/fcm-test/config.example.js scripts/dev/fcm-test/config.js` and fill in the Firebase **web** config and VAPID key. `config.js` is gitignored.
2. Start the API with `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (service account) and `CORS_ORIGIN=http://localhost:8085`.
3. `node scripts/dev/fcm-test/serve.js` and open http://localhost:8085.
4. Log in as an admin, allow notifications, register the device, send a test push. The log shows foreground pushes; background pushes appear as system notifications.

The web config and the service account must belong to the **same Firebase project**. FCM rejects tokens from another project (`messaging/mismatched-credential` / SenderId mismatch).
