// Shared MQTT helpers (moved verbatim from src/edge/mqtt/handlers.js, phase 5c), used by core and by the
// per-module handlers (modules/<name>/mqtt.js).
const crypto = require('crypto');

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

// Payloads must be a JSON object; empty payloads (e.g. clearing a retained message) are ignored by callers
const parseJsonObject = (payload) => {
  const data = JSON.parse(payload);
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('MQTT payload must be a JSON object');
  }
  return data;
};

// Constant-time comparison of the shared service credential
const tokenMatches = (provided, expected) => {
  if (typeof provided !== 'string' || !expected) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
};

module.exports = { ID_PATTERN, parseJsonObject, tokenMatches };
