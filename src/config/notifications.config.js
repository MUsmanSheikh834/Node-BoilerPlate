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
    firebase: env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY ? {
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    } : null,
    // 'log' provider (pino only) is allowed outside production
    smsProvider: env.NOTIFICATIONS_SMS_PROVIDER || (isProd ? null : 'log'),
    webhook: env.NOTIFICATIONS_WEBHOOK_URL ? { url: env.NOTIFICATIONS_WEBHOOK_URL, secret: env.NOTIFICATIONS_WEBHOOK_SECRET || null } : null
  };
};

module.exports = { getNotificationConfig };
