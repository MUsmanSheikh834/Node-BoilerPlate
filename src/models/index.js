const { masterDb, replicaDb } = require('../config/database.config');
const defineUserModel = require('./user.model');
const defineOrderModel = require('./order.model');
const defineProductModel = require('./product.model');
const { logger } = require('../utils/logger');

let modelsCache = null;

/**
 * Initialize all models with associations
 * @returns {object} Initialized models
 */
const initializeModels = (masterDb, options = {}) => {
  // Return cached models if already initialized
  if (modelsCache && !options.skipCache) {
    logger.debug('📋 Returning cached models');
    return modelsCache;
  }

  try {
    logger.info('🗃️ Initializing models...');

    // Validate database connections
    if (!masterDb) {
      throw new Error('Master database connection not available');
    }

    const models = {};

    // Define models
    logger.debug('📝 Defining User model...');
    models.User = defineUserModel(masterDb);

    logger.debug('📝 Defining Product model...');
    models.Product = defineProductModel(masterDb);

    logger.debug('📝 Defining Order model...');
    models.Order = defineOrderModel(masterDb);


    // Define associations
    logger.debug('🔗 Setting up model associations...');
    
    models.User.hasMany(models.Order, {
      foreignKey: 'userId',
      as: 'orders'
    });

    models.Order.belongsTo(models.User, {
      foreignKey: 'userId',
      as: 'user'
    });

    models.User.hasMany(models.Product,{
      foreignKey: 'createdBy',
      as: 'products'
    });

    models.Product.belongsTo(models.User, {
      foreignKey: 'createdBy',
      as: 'creator'
    });


    // Cache the models
    modelsCache = models;

    async function syncModels() {
      for (const model in models) {
        await models[model].sync({ alter: true })
      }
      logger.info('In the development phase, models synced')
    }

    if (process.env.NODE_ENV === 'development' && !options.skipCache) syncModels();
    else logger.warn("Models should be synced separately")

    logger.info(`✅ Models initialized successfully (${Object.keys(models).length} models)`);
    return models;

  } catch (error) {
    logger.error('❌ Model initialization failed:', error);
    throw new Error(`Model initialization failed: ${error.message}`);
  }
};

/**
 * Get individual model by name
 * @param {string} modelName - Name of the model
 * @returns {object} Sequelize model
 */
const getModel = (modelName) => {
  const models = initializeModels();

  if (!models[modelName]) {
    throw new Error(`Model '${modelName}' not found. Available models: ${Object.keys(models).join(', ')}`);
  }

  return models[modelName];
};

/**
 * Clear models cache (useful for testing)
 */
const clearModelsCache = () => {
  modelsCache = null;
  logger.debug('🗑️ Models cache cleared');
};

/**
 * Get model statistics
 */
const getModelStats = () => {
  if (!modelsCache) {
    return { initialized: false };
  }

  const stats = {
    initialized: true,
    totalModels: Object.keys(modelsCache).length,
    models: Object.keys(modelsCache),
    associations: {}
  };

  // Get association info
  Object.entries(modelsCache).forEach(([name, model]) => {
    stats.associations[name] = {
      hasMany: Object.keys(model.associations).filter(key =>
        model.associations[key].associationType === 'HasMany'
      ),
      belongsTo: Object.keys(model.associations).filter(key =>
        model.associations[key].associationType === 'BelongsTo'
      )
    };
  });

  return stats;
};

module.exports = {
  initializeModels,
  getModel,
  clearModelsCache,
  getModelStats
};
