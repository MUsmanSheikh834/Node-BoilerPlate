const { logger, logRequest } = require('../../logger/logger');
const { v4: uuidv4 } = require('uuid');

const loggingHook = async (request, reply) => {
  // Generate request ID if not present
  if (!request.id) {
    request.id = request.headers['x-request-id'] || uuidv4();
  }

  // Set request ID in response headers
  reply.header('x-request-id', request.id);

  // Log request start
  logger.info({
    type: 'request_start',
    requestId: request.id,
    method: request.method,
    url: request.url,
    userAgent: request.headers['user-agent'],
    ip: request.ip
  });
};

// Accept a caller-supplied id only if it is a short, header-safe token (prevents header injection / log bloat)
const sanitizeId = (value) => (typeof value === 'string' && /^[\w.:-]{1,128}$/.test(value) ? value : null);

// Request context hook - adds contextual information
const contextHook = async (request, reply) => {
  request.context = {
    startTime: Date.now(),
    requestId: request.id,
    userAgent: request.headers['user-agent'],
    ip: request.ip,
    correlationId: sanitizeId(request.headers['x-correlation-id']) || uuidv4()
  };

  // Set correlation ID in response
  reply.header('x-correlation-id', request.context.correlationId);
};

// Performance monitoring hook
const performanceHook = async (request, _reply) => {
  // `segments` holds durations (ms); start timestamps are kept apart so getMetrics() never exposes raw epochs
  const segments = {
    auth: 0,
    validation: 0,
    business: 0,
    database: 0,
    total: 0
  };
  const started = {};

  request.performance = {
    start: (segment) => {
      started[segment] = Date.now();
    },
    end: (segment) => {
      if (started[segment]) {
        const duration = Date.now() - started[segment];
        segments[segment] = duration;
        delete started[segment];
        logger.debug({
          type: 'performance_segment',
          requestId: request.id,
          segment,
          duration
        });
      }
    },
    getMetrics: () => segments
  };
};

// Combined onSend hook for logging and performance
const onSendHook = async (request, reply, payload) => {
  const duration = Date.now() - (request.context?.startTime ?? Date.now());

  // Logging hook onSend logic
  logRequest(request, reply, duration);
  reply.header('x-response-time', `${duration}ms`);

  if (duration > 1000) {
    logger.warn({
      type: 'slow_request',
      requestId: request.id,
      method: request.method,
      url: request.url,
      duration,
      statusCode: reply.statusCode
    }, `Slow request detected: ${duration}ms`);
  }

  // Performance hook onSend logic
  if (request.performance && request.context) {
    const segments = request.performance.getMetrics();
    segments.total = Date.now() - request.context.startTime;
    
    if (segments.total > 100) {
      logger.info({
        type: 'request_performance',
        requestId: request.id,
        metrics: segments
      });
    }
  }

  return payload;
};

module.exports = {
  loggingHook,
  contextHook,
  performanceHook,
  onSendHook
};