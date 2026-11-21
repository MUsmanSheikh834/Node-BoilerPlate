const { logger } = require('../../logger/logger');
const { metrics } = require('../../monitoring/prometheus');
const { ValidationError, UnauthorizedError } = require('../../errors/errors');

const eventSchemas = {
  'order:create': 'orderCreate',
  'order:update': 'orderUpdate',
  'order:getAll': 'orderQuery',

  'user:update': 'userUpdate',

  'login': 'login',
  'register': 'userCreate'
}

// Keys the handler needs but the (strict / HTTP-shaped) schema does not describe: kept out of
// validation and merged back afterwards
const passthroughKeys = {
  'order:update': ['orderId', 'metadata'], // trackingNumber / carrier / notes ARE validated (required when shipped)
  'order:getAll': ['userId']
}

// Socket.IO lifecycle events: their args are not client payloads
const lifecycleEvents = ['disconnect', 'disconnecting', 'error', 'connect_error', 'newListener', 'removeListener'];

const toPlain = (obj) => (obj == null ? obj : JSON.parse(JSON.stringify(obj)));

// Events with a *Response schema are filtered by their serializer (same schemas as the HTTP responses).
// Every other emit (user:get, user:update, order:*, ...) goes through this sanitizer, so credentials and
// tokens can never leave over a socket even if a model/handler returns them.
const SENSITIVE_KEYS = new Set(['password', 'emailVerificationToken', 'passwordResetToken', 'passwordResetExpires', 'accessToken', 'refreshToken']);
const stripSensitive = (value) => {
  if (Array.isArray(value)) return value.map(stripSensitive);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !SENSITIVE_KEYS.has(k)).map(([k, v]) => [k, stripSensitive(v)]));
  }
  return value;
};

// Client payloads arrive either as a JSON string or as an already-parsed object
const parsePayload = (raw) => {
  if (raw === undefined || raw === null) return {};
  const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError('Unexpected data in socket event');
  }
  return value;
};

// allowAnonymous: let a client connect without a token (used by the main namespace so that the public
// 'login' / 'register' events can be reached). defineSocketPerformanceMiddleware then refuses every other event.
const authMiddleware = (io, container, { allowAnonymous = false } = {}) => {
  return async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
      if (!token || typeof token !== 'string') {
        if (allowAnonymous) return next();
        return next(new Error('Authentication required'));
      }

      // Remove 'Bearer ' prefix if present
      const cleanToken = token.replace('Bearer ', '');

      try {
        // Verify JWT token
        const decoded = await io.jwt.verify(cleanToken);

        // Get user from database
        const userRepository = container.resolve('userRepository');
        const user = await userRepository.findById(decoded.id);

        if (!user || user.status !== 'active') {
          return next(new Error('User not found or inactive'));
        }

        // Attach user info to socket
        socket.userId = user.id;
        socket.userEmail = user.email;
        socket.userRole = user.role;

        logger.debug({ socketId: socket.id, userId: user.id }, 'Socket authenticated');

        next();
      } catch (error) {
        logger.error({ err: error }, 'Socket auth error');
        next(new Error('Invalid token'));
      }
    } catch (error) {
      logger.error({ err: error }, 'Socket authentication failed');
      next(new Error('Authentication failed'));
    }
  };
};

// Wraps socket.on / socket.emit for every event of the socket:
//  - on: parse the payload, authorize (authenticated sockets only, except publicEvents), validate against
//    the event schema and hand the *validated* payload to the handler (acks are passed through untouched)
//  - emit: serialize responses of schema-backed events with the matching serializer (strips unknown fields)
function defineSocketPerformanceMiddleware(container, { publicEvents = [], requireAuth = true } = {}) {

  return function (socket, next) {

    // Store original emit and on methods
    const originalOn = socket.on;
    const originalEmit = socket.emit;
    const validator = container.resolve('validator');
    const serializer = container.resolve('serializer');
    // Override on method to measure performance

    socket.on = function (event, handler) {
      return originalOn.call(socket, event, async (...args) => {

        // Lifecycle events carry no client payload: call the handler as-is
        if (lifecycleEvents.includes(event)) {
          return handler(...args);
        }

        const ack = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
        const fail = (error, message) => {
          logger.error({ err: error, event, socketId: socket.id }, 'Failed to handle socket event');
          const payload = { message: message || error.message, ...(error.details ? { details: error.details } : {}) };
          if (ack) ack({ success: false, error: payload });
          socket.emit('error', payload);
        };

        try {
          if (requireAuth && !socket.userId && !publicEvents.includes(event)) {
            throw new UnauthorizedError('Authentication required');
          }

          const rest = ack ? args.slice(1, -1) : args.slice(1);
          let data = parsePayload(args[0]);

          const schemaKey = eventSchemas[event];
          const validate = schemaKey && validator[schemaKey];
          if (validate) {
            const extra = {};
            const toValidate = { ...data };
            for (const key of passthroughKeys[event] || []) {
              if (key in toValidate) {
                extra[key] = toValidate[key];
                delete toValidate[key];
              }
            }

            // ajv validates in place (coercion + defaults), so this is the validated payload
            if (!validate(toValidate)) {
              const details = (validate.errors || []).map(err => ({
                field: (err.instancePath || '').replace(/^\//, '').replace(/\//g, '.') || err.params?.missingProperty || '',
                message: err.message
              }));
              throw new ValidationError('Validation failed', details);
            }
            data = { ...toValidate, ...extra };
          }

          const start = performance.now();
          await handler(data, ...rest, ...(ack ? [ack] : []));
          const duration = performance.now() - start;

          metrics.recordSocketEvent(event, duration);
          // Log performance metrics
          logger.debug({ event, durationMs: Number(duration.toFixed(3)) }, 'Socket event handled');
        } catch (error) {
          fail(error, error instanceof SyntaxError ? 'Invalid JSON payload' : undefined);
        }
      });
    };

    socket.emit = function (event, ...args) {
      const schemaKey = eventSchemas[event];
      const serialize = schemaKey && serializer[`${schemaKey}Response`];
      const payload = args[0];

      if (serialize && args.length === 1 && payload && typeof payload === 'object' && !(payload instanceof Error)) {
        try {
          // The serializer returns a JSON string: emit the object form
          args = [JSON.parse(serialize(toPlain(payload)))];
        } catch (error) {
          logger.error({ err: error, event }, 'Failed to serialize socket response');
          return originalEmit.call(socket, 'error', { message: 'Failed to serialize response' });
        }
      }

      if (!serialize && event !== 'error') {
        // toPlain applies the model toJSON (which already drops password/tokens); stripSensitive is the safety net
        args = args.map((arg) => (arg && typeof arg === 'object' && !(arg instanceof Error) ? stripSensitive(toPlain(arg)) : arg));
      }

      return originalEmit.call(socket, event, ...args);
    };

    next();
  }
}

const rateLimitMiddleware = (maxRequests = 100, windowMs = 60000) => {
  const requests = new Map();

  return (socket, next) => {
    const now = Date.now();
    const userId = socket.userId || socket.id;

    if (!requests.has(userId)) {
      requests.set(userId, []);
    }

    const userRequests = requests.get(userId);
    const recentRequests = userRequests.filter(timestamp => now - timestamp < windowMs);

    if (recentRequests.length >= maxRequests) {
      return next(new Error('Rate limit exceeded'));
    }

    recentRequests.push(now);
    requests.set(userId, recentRequests);

    next();
  };
};

const validationMiddleware = (schema) => {
  return (socket, next) => {
    const { error } = schema.validate(socket.data);

    if (error) {
      return next(new Error(`Validation error: ${error.message}`));
    }

    next();
  };
};

module.exports = {
  authMiddleware,
  rateLimitMiddleware,
  validationMiddleware,
  defineSocketPerformanceMiddleware
};