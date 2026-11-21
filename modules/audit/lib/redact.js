// Secrets never reach the audit log: any key that contains one of the configured names (case and
// separators ignored: refresh_token, refreshToken, newPassword...) has its value replaced.
const REDACTED = '[REDACTED]';
const MAX_DEPTH = 8;

const normalize = (key) => String(key).toLowerCase().replace(/[^a-z0-9]/g, '');

const isSensitiveKey = (key, redactKeys) => {
  const k = normalize(key);
  return redactKeys.some((r) => k.includes(normalize(r)));
};

/** Deep copy of `value` with sensitive values replaced. Dates become ISO strings; cycles/depth are cut. */
const redact = (value, redactKeys, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (typeof value !== 'object') return typeof value === 'function' ? undefined : value;
  if (depth >= MAX_DEPTH) return '[MAX_DEPTH]';
  if (Array.isArray(value)) return value.map((v) => redact(v, redactKeys, depth + 1));
  if (typeof value.toJSON === 'function') return redact(value.toJSON(), redactKeys, depth + 1);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = isSensitiveKey(k, redactKeys) ? REDACTED : redact(v, redactKeys, depth + 1);
  }
  return out;
};

/** Redacts and caps the serialised size, so one huge body cannot bloat the table. */
const redactCapped = (value, redactKeys, maxBytes) => {
  const clean = redact(value, redactKeys);
  if (clean === undefined || clean === null) return clean;
  if (maxBytes > 0 && Buffer.byteLength(JSON.stringify(clean)) > maxBytes) return { _truncated: true };
  return clean;
};

module.exports = { redact, redactCapped, isSensitiveKey, REDACTED };
