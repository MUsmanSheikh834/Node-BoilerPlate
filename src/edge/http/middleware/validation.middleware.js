const { logger } = require('../../../utils/logger');

/**
 * Validation Middleware Factory
 * Creates validation middleware that uses schemas from DI container
 * @param {object} dependencies - Injected dependencies
 * @returns {object} Validation middleware functions
 */
const createValidationMiddleware = ({ userSchema, orderSchema, validator }) => {
  
  /**
   * Create validation middleware for specific schema and target
   * @param {string} schemaType - Schema type ('user' or 'order')
   * @param {string} schemaName - Name of the schema to use
   * @param {string} target - Target to validate ('body', 'params', 'query')
   * @returns {Function} Fastify middleware function
   */
  const validate = (schemaType, schemaName, target = 'body') => {
    return async (request, reply) => {
      try {
        const schemaCollection = getSchemaCollection(schemaType);
        const dataToValidate = getDataToValidate(request, target);

        // Validate using the specified schema
        const validatedData = await validator.validate(dataToValidate, schemaName, schemaCollection);

        // Set validated data back to request
        setValidatedData(request, target, validatedData);

        logger.debug(`✅ Validation passed for ${schemaType}.${schemaName}`, {
          target,
          dataKeys: Object.keys(validatedData)
        });

      } catch (error) {
        logger.warn(`❌ Validation failed for ${schemaType}.${schemaName}:`, {
          target,
          error: error.message,
          details: error.details || []
        });

        return reply.code(400).send({
          success: false,
          error: 'Validation failed',
          message: error.message,
          details: error.details || []
        });
      }
    };
  };

  /**
   * Validate user creation data
   */
  const validateUserCreate = () => validate('user', 'userCreate', 'body');

  /**
   * Validate user update data
   */
  const validateUserUpdate = () => validate('user', 'userUpdate', 'body');

  /**
   * Validate user login data
   */
  const validateUserLogin = () => validate('user', 'login', 'body');

  /**
   * Validate password change data
   */
  const validatePasswordChange = () => validate('user', 'passwordChange', 'body');

  /**
   * Validate password reset data
   */
  const validatePasswordReset = () => validate('user', 'passwordReset', 'body');

  /**
   * Validate user preferences data
   */
  const validateUserPreferences = () => validate('user', 'userPreferences', 'body');

  /**
   * Validate refresh token data
   */
  const validateRefreshToken = () => validate('user', 'refreshToken', 'body');

  /**
   * Validate bulk user creation data
   */
  const validateBulkUserCreate = () => validate('user', 'bulkUserCreate', 'body');

  /**
   * Validate forgot password data
   */
  const validateForgotPassword = () => validate('user', 'forgotPassword', 'body');

  /**
   * Validate password reset data
   */
  const validatePasswordResetToken = () => validate('user', 'passwordReset', 'body');

  /**
   * Validate order creation data
   */
  const validateOrderCreate = () => validate('order', 'orderCreate', 'body');

  /**
   * Validate order update data
   */
  const validateOrderUpdate = () => validate('order', 'orderUpdate', 'body');

  /**
   * Validate order status update data
   */
  const validateOrderStatus = () => validate('order', 'orderStatus', 'body');

  /**
   * Validate order query parameters
   */
  const validateOrderQuery = () => validate('order', 'orderQuery', 'query');

  /**
   * Validate UUID parameters
   */
  const validateUUIDParam = (paramName = 'id') => {
    return async (request, reply) => {
      try {
        const paramValue = request.params[paramName];
        
        if (!validator.isUUID(paramValue)) {
          return reply.code(400).send({
            success: false,
            error: 'Invalid parameter',
            message: `${paramName} must be a valid UUID`
          });
        }

        logger.debug(`✅ UUID validation passed for ${paramName}: ${paramValue}`);

      } catch (error) {
        logger.warn(`❌ UUID validation failed for ${paramName}:`, error.message);
        
        return reply.code(400).send({
          success: false,
          error: 'Validation failed',
          message: error.message
        });
      }
    };
  };

  /**
   * Validate pagination parameters
   */
  const validatePagination = () => {
    return async (request, reply) => {
      try {
        const validatedQuery = validator.validatePagination(request.query);
        request.query = { ...request.query, ...validatedQuery };

        logger.debug('✅ Pagination validation passed', validatedQuery);

      } catch (error) {
        logger.warn('❌ Pagination validation failed:', error.message);
        
        return reply.code(400).send({
          success: false,
          error: 'Invalid pagination parameters',
          message: error.message
        });
      }
    };
  };

  /**
   * Get schema collection by type
   * @private
   */
  const getSchemaCollection = (schemaType) => {
    switch (schemaType) {
      case 'user':
        return userSchema;
      case 'order':
        return orderSchema;
      default:
        throw new Error(`Unknown schema type: ${schemaType}`);
    }
  };

  /**
   * Get data to validate from request
   * @private
   */
  const getDataToValidate = (request, target) => {
    switch (target) {
      case 'body':
        return request.body || {};
      case 'params':
        return request.params || {};
      case 'query':
        return request.query || {};
      default:
        throw new Error(`Unknown validation target: ${target}`);
    }
  };

  /**
   * Set validated data back to request
   * @private
   */
  const setValidatedData = (request, target, validatedData) => {
    switch (target) {
      case 'body':
        request.body = validatedData;
        break;
      case 'params':
        request.params = validatedData;
        break;
      case 'query':
        request.query = validatedData;
        break;
    }
  };

  return {
    validate,
    validateUserCreate,
    validateUserUpdate,
    validateUserLogin,
    validatePasswordChange,
    validatePasswordReset,
    validateUserPreferences,
    validateRefreshToken,
    validateBulkUserCreate,
    validateForgotPassword,
    validatePasswordResetToken,
    validateOrderCreate,
    validateOrderUpdate,
    validateOrderStatus,
    validateOrderQuery,
    validateUUIDParam,
    validatePagination
  };
};

module.exports = { createValidationMiddleware };
