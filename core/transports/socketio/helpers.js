// Shared Socket.IO handler helpers (moved verbatim from src/edge/socketio/handlers.js, phase 5c), used by core and by
// the per-module handlers (modules/<name>/socket.js).
const { logger } = require('../../logger/logger');

// Payloads normally arrive already parsed/validated by defineSocketPerformanceMiddleware; tolerate raw JSON strings
// when a handler is called directly
const toObject = (data) => {
  // LEGACY: const value = typeof data === 'string' ? toObject(data) : data; (recursed forever on a string)
  let value = data;
  if (typeof data === 'string') {
    try { value = JSON.parse(data); } catch { value = null; }
  }
  return value && typeof value === 'object' ? value : {};
};

// Expected application errors (4xx) are reported to the client only; log unexpected ones
const logUnexpected = (error, message) => {
  if (!error.statusCode || error.statusCode >= 500) logger.error({ err: error }, message);
};


const actorOf = (socket) => (socket.userId ? { id: socket.userId, role: socket.userRole } : null);

module.exports = { toObject, logUnexpected, actorOf };
