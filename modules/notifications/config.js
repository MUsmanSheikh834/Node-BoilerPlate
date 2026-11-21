// Notification module settings, read from env in one place (see src/notifications/README.md).
const bool = (value, fallback) => (value === undefined || value === '' ? fallback : String(value).toLowerCase() === 'true');
const int = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

// "push:sms,sms:email" -> { push: 'sms', sms: 'email' }
const parseFallbacks = (raw, fallback) => {
  if (raw === undefined) return fallback;
  return Object.fromEntries(String(raw).split(',').map((p) => p.trim().split(':')).filter(([a, b]) => a && b));
};

// Firebase service account, in order of precedence (same options as the Attendance backend):
// 1. FIREBASE_SERVICE_ACCOUNT_JSON: the service account JSON itself, or base64 of it
// 2. FIREBASE_CREDENTIALS_PATH: path to the JSON file (keep it outside the repo)
// 3. FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY ("\n" escapes allowed)
// Returns { projectId, clientEmail, privateKey } or null (push disabled). Never throws: a bad value disables push.
const getFirebaseCredentials = (env) => {
  const fromAccount = (sa) => (sa && sa.project_id && sa.client_email && sa.private_key
    ? { projectId: sa.project_id, clientEmail: sa.client_email, privateKey: sa.private_key }
    : null);
  try {
    if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const raw = env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
      return fromAccount(JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')));
    }
    if (env.FIREBASE_CREDENTIALS_PATH) {
      const fs = require('fs');
      const path = require('path');
      return fromAccount(JSON.parse(fs.readFileSync(path.resolve(env.FIREBASE_CREDENTIALS_PATH), 'utf8')));
    }
  } catch {
    return null;
  }
  return env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
    ? { projectId: env.FIREBASE_PROJECT_ID, clientEmail: env.FIREBASE_CLIENT_EMAIL, privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') }
    : null;
};

const getNotificationConfig = (env = process.env) => {
  const isProd = env.NODE_ENV === 'production';
  return {
    isProd,
    // Interval worker (retries + unread fallbacks): on by default, off in tests
    workerEnabled: bool(env.NOTIFICATIONS_WORKER_ENABLED, env.NODE_ENV !== 'test'),
    workerIntervalMs: int(env.NOTIFICATIONS_WORKER_INTERVAL_MS, 30000),
    maxAttempts: Math.max(1, int(env.NOTIFICATIONS_MAX_ATTEMPTS, 5)),
    retryBaseMs: int(env.NOTIFICATIONS_RETRY_BASE_MS, 30000),
    retryMaxMs: int(env.NOTIFICATIONS_RETRY_MAX_MS, 3600000),
    fallbacks: parseFallbacks(env.NOTIFICATIONS_FALLBACKS, { push: 'sms' }),
    queueEnabled: bool(env.NOTIFICATIONS_QUEUE_ENABLED, true),
    smtp: env.SMTP_HOST ? {
      host: env.SMTP_HOST,
      port: int(env.SMTP_PORT, 587),
      secure: bool(env.SMTP_SECURE, false),
      user: env.SMTP_USER || undefined,
      pass: env.SMTP_PASS || undefined
    } : null,
    emailFrom: env.NOTIFICATIONS_EMAIL_FROM || env.SMTP_FROM || 'no-reply@localhost',
    // LEGACY: only the three separate variables were supported; see getFirebaseCredentials below
    // firebase: env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY ? {
    //   projectId: env.FIREBASE_PROJECT_ID,
    //   clientEmail: env.FIREBASE_CLIENT_EMAIL,
    //   privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    // } : null,
    // END LEGACY
    firebase: getFirebaseCredentials(env),
    // Optional Android notification channel for visible pushes (must exist in the mobile app)
    fcmAndroidChannelId: env.FCM_ANDROID_CHANNEL_ID || null,
    // 'log' provider (pino only) is allowed outside production
    smsProvider: env.NOTIFICATIONS_SMS_PROVIDER || (isProd ? null : 'log'),
    webhook: env.NOTIFICATIONS_WEBHOOK_URL ? { url: env.NOTIFICATIONS_WEBHOOK_URL, secret: env.NOTIFICATIONS_WEBHOOK_SECRET || null } : null
  };
};

module.exports = { getNotificationConfig, getFirebaseCredentials };
