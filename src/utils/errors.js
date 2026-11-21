// @ts-check
/** Base operational error: carries an HTTP status and a machine-readable code. */
class AppError extends Error {
  /**
   * @param {string} message
   * @param {number} [statusCode]
   * @param {string} [code]
   * @param {any} [details]
   */
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

class ValidationError extends AppError {
  /** @param {string} [message] @param {any} [details] */
  constructor(message = 'Validation failed', details) { super(message, 400, 'VALIDATION_ERROR', details); }
}
class UnauthorizedError extends AppError {
  /** @param {string} [message] */
  constructor(message = 'Unauthorized') { super(message, 401, 'UNAUTHORIZED'); }
}
class ForbiddenError extends AppError {
  /** @param {string} [message] */
  constructor(message = 'Forbidden') { super(message, 403, 'FORBIDDEN'); }
}
class NotFoundError extends AppError {
  /** @param {string} [message] */
  constructor(message = 'Not found') { super(message, 404, 'NOT_FOUND'); }
}
class ConflictError extends AppError {
  /** @param {string} [message] */
  constructor(message = 'Conflict') { super(message, 409, 'CONFLICT'); }
}

module.exports = { AppError, ValidationError, UnauthorizedError, ForbiddenError, NotFoundError, ConflictError };
