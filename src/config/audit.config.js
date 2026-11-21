// Audit log settings. Read lazily (not at require time) so tests and scripts can change the env first.
const DEFAULT_REDACT_KEYS = [
  'password', 'token', 'refreshtoken', 'accesstoken', 'secret', 'authorization', 'cookie',
  'apikey', 'cardnumber', 'cardno', 'cvv', 'cvc', 'pin'
];

const toInt = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const getAuditConfig = (env = process.env) => ({
  enabled: env.AUDIT_ENABLED !== 'false',
  partitioning: env.AUDIT_PARTITIONING !== 'false',
  partitionsAhead: toInt(env.AUDIT_PARTITIONS_AHEAD, 2),
  partitionCheckMs: toInt(env.AUDIT_PARTITION_CHECK_HOURS, 12) * 3600 * 1000,
  retentionDays: toInt(env.AUDIT_RETENTION_DAYS, 365),
  retentionDrop: env.AUDIT_RETENTION_DROP === 'true',
  asyncWrite: env.AUDIT_ASYNC !== 'false',
  queue: env.AUDIT_QUEUE || 'audit.events',
  batchSize: toInt(env.AUDIT_BATCH_SIZE, 100) || 100,
  flushMs: toInt(env.AUDIT_FLUSH_MS, 1000),
  hashChain: env.AUDIT_HASH_CHAIN !== 'false',
  maxBodyBytes: toInt(env.AUDIT_MAX_BODY_BYTES, 8192),
  exportMaxRows: toInt(env.AUDIT_EXPORT_MAX_ROWS, 10000) || 10000,
  failedFile: env.AUDIT_FAILED_FILE || 'logs/audit-failed.jsonl',
  redactKeys: [
    ...DEFAULT_REDACT_KEYS,
    ...String(env.AUDIT_REDACT_KEYS || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean)
  ],
  excludePaths: ['/health', '/metrics', '/documentation']
});

module.exports = { getAuditConfig, DEFAULT_REDACT_KEYS };
