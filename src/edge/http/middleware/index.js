const { createValidationMiddleware } = require('./validation.middleware');

/**
 * Middleware Factory
 * Creates middleware instances using DI container
 * @param {object} container - DI Container instance
 * @returns {object} Middleware collection
 */
const createMiddleware = (container) => {
  // Resolve dependencies from container
  const userSchema = container.resolve('userSchema');
  const orderSchema = container.resolve('orderSchema'); 
  const validator = container.resolve('validator');

  // Create validation middleware
  const validationMiddleware = createValidationMiddleware({
    userSchema,
    orderSchema,
    validator
  });

  return {
    validation: validationMiddleware
  };
};

module.exports = { createMiddleware };
