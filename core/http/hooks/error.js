const { logger } = require('../../logger/logger');
const { HTTP_STATUS, ERROR_MESSAGES } = require('../../constants/constants');

  // LEGACY (old code): Log the error with context
const errorHook = (error, request, reply) => {
  let statusCode;
  let message;
  let details;

  // Handle specific error types
  if (error.validation) {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = error.message;
    details = error.validation;
  } else if (error.name === 'SequelizeUniqueConstraintError') {
    statusCode = HTTP_STATUS.CONFLICT;
    message = 'Duplicate entry found';
    details = error.errors?.map(e => ({ field: e.path, message: e.message }));
  } else if (error.name === 'SequelizeValidationError') {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = 'Validation failed';
    details = error.errors?.map(e => ({ field: e.path, message: e.message }));
  } else if (error.isOperational || (error.statusCode >= 400 && error.statusCode < 500)) {
    statusCode = error.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
    message = error.message;
    details = error.details;
  } else {
    statusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR;
    message = 'Internal Server Error';
  }

  if (statusCode >= 500) {
    logger.error({ err: error, requestId: request.id, method: request.method, url: request.url }, error.message);
  }

  const body = {
    statusCode,
    error: statusCode >= 500 ? ERROR_MESSAGES.INTERNAL_ERROR : (error.name || 'Error'),
    message,
    ...(details && { details }),
    ...(statusCode >= 500 && process.env.NODE_ENV === 'development' && { stack: error.stack })
  };

  // Default to internal server error
  return reply.code(statusCode).send(body);
};

// Not found handler
const notFoundHandler = (request, reply) => {
  reply.code(HTTP_STATUS.NOT_FOUND).send({
    error: 'Not Found',
    message: `Route ${request.method} ${request.url} not found`,
    statusCode: HTTP_STATUS.NOT_FOUND
  });
};

// Method not allowed handler
const methodNotAllowedHandler = (request, reply) => {
  reply.code(405).send({
    error: 'Method Not Allowed',
    message: `Method ${request.method} not allowed for ${request.url}`,
    statusCode: 405
  });
};

module.exports = {
  errorHook,
  notFoundHandler,
  methodNotAllowedHandler
};