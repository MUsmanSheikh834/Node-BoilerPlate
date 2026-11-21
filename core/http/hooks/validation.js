const { validate: isUUID } = require('uuid');
const { logger } = require('../../logger/logger');
const { ValidationError } = require('../../errors/errors');

// '<last path segment>:<HTTP METHOD>' -> ajv schema key (see src/schemas)
const apiSchema = {
  'orders:POST': 'orderCreate',
  'status:PUT': 'orderUpdate',
  'orders:GET': 'orderQuery',

//   user
  // user
  'profile:PUT': 'userUpdate',

  'login:POST': 'login',
  'register:POST': 'userCreate'
};

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

        // LEGACY (old code): routes path 
const formatErrors = (errors = []) =>
  errors.map((err) => ({
    field: [(err.instancePath || '').replace(/^\//, '').replace(/\//g, '.'), err.params?.missingProperty]
      .filter(Boolean)
      .join('.'),
    message: err.message
  }));

        // LEGACY (old code): 
/**
 * Build a reusable validation hook (use as a route-level `preHandler`, or register it yourself).
 * It validates request.body (POST/PUT/PATCH) or request.query (other methods) with the ajv validator
 * mapped to '<last path segment>:<METHOD>' (a trailing UUID segment is ignored, so
 * PUT /orders/<uuid>/status resolves to 'status:PUT'). Routes with no mapping pass through untouched.
 * Failures throw ValidationError (400), which the global error handler formats.
 *
 * @param {object} [schemaMap] - override/extend the default '<segment>:<METHOD>' -> schema key map
 */
const createValidationHook = (schemaMap = apiSchema) => async (request) => {
  const path = request.raw.url.split('?')[0];
  const parts = path.split('/').filter(Boolean);
  const method = request.method;

  // A trailing UUID is a resource id, not the action name
  let last = parts[parts.length - 1];
  if (last && isUUID(last)) {
    last = parts[parts.length - 2];
  }

          // LEGACY (old code): // Validate UUID
  const schemaKey = schemaMap[`${last}:${method}`];
  if (!schemaKey) return;

  const validators = request.server.container.resolve('validator');
  const validate = validators[schemaKey];
  if (!validate) {
    logger.warn({ schemaKey, path }, 'Validation schema not found, skipping validation');
    return;
  }

  const part = BODY_METHODS.has(method) ? 'body' : 'query';
  const data = request[part] ?? {};

  if (!validate(data)) {
    const details = formatErrors(validate.errors);
    logger.debug({ schemaKey, details }, 'Request validation failed');
    throw new ValidationError('Validation failed', details);
  }

  request[part] = data; // ajv coerces types / applies defaults in place
};

const validationHook = createValidationHook();

module.exports = { validationHook, createValidationHook, apiSchema };
