const { masterDb: _masterDb, replicaDb: _replicaDb } = require('../config/database');
// LEGACY: hard-coded model requires; models are now discovered from modules/<n>/models/*.js (see core/discovery/discovery.js)
// const defineUserModel = require('../../src/models/user.model');
// const defineOrderModel = require('../../src/models/order.model');
// END LEGACY
const { defineModels, getSyncOrder, discoverModuleModelDefiners } = require('../discovery/discovery');
const { logger } = require('../logger/logger');

let modelsCache = null;
let modelsSyncPromise = Promise.resolve();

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

    // Define every model definer (modules/<n>/models/*.js and any LEGACY src/models/*.model.js), then run their associate(models) hooks
    logger.debug('📝 Defining models...');
    // plus modules/<n>/models/*.js of the registered modules (same convention, same sync order)
    const models = defineModels(masterDb, undefined, discoverModuleModelDefiners());
    // LEGACY: const models = defineModels(masterDb); (src/models only)

    // LEGACY: hard-coded model list and associations (now Order.associate in order.model.js)
    // const models = {};
    // logger.debug('📝 Defining User model...');
    // models.User = defineUserModel(masterDb);
    // logger.debug('📝 Defining Order model...');
    // models.Order = defineOrderModel(masterDb);
    // logger.debug('🔗 Setting up model associations...');
    // models.User.hasMany(models.Order, {
    //   foreignKey: 'userId',
    //   as: 'orders'
    // });
    // models.Order.belongsTo(models.User, {
    //   foreignKey: 'userId',
    //   as: 'user'
    // });

    // // Sync models to replica (read-only)
    // logger.debug('🔄 Syncing models to replica database...');
    // Object.keys(models).forEach(modelName => {
    //   const model = models[modelName];
    //   replicaDb.models[modelName] = model;
    // });

    // Cache the models
    // END LEGACY
    modelsCache = models;

    // DB_SYNC=true forces sync, DB_SYNC=false disables it; by default it only runs in development
    const syncEnabled = process.env.DB_SYNC !== undefined
      ? process.env.DB_SYNC === 'true'
      : process.env.NODE_ENV === 'development';

    async function syncModels() {
      // Parents before children (derived from belongsTo associations / dependsOn hints)
      for (const model of getSyncOrder(models)) {
        await models[model].sync({ alter: true });
      }
      // LEGACY: hard-coded order ('Users first: orders reference the users table')
      // for (const model of ['User', 'Order']) {
      //   if (models[model]) await models[model].sync({ alter: true });
      // }
      // END LEGACY
      logger.info('Models synced');
    }

    if (syncEnabled && !options.skipCache) {
      // initializeModels is synchronous, so the sync runs in the background; failures must not go unhandled
      modelsSyncPromise = syncModels().catch((error) => {
        logger.error({ err: error }, 'Model sync failed');
      });
    } else {
      logger.warn('Models should be synced separately');
    }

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

// Resolves when the (optional) schema sync has finished; callers that need the tables can await it
const waitForModelSync = () => modelsSyncPromise;

module.exports = {
  initializeModels,
  waitForModelSync,
  getModel,
  clearModelsCache,
  getModelStats
};

// const { masterDb, replicaDb } = require('../config/database');
// const defineUserModel = require('../../src/models/user.model');
// const defineOrderModel = require('../../src/models/order.model');
// const { logger } = require('../logger/logger');

// const models = {};

// const initializeModels = () => {
//   try {
//     // Define models
//     models.User = defineUserModel();
//     models.Order = defineOrderModel();

//     // Define associations
//     models.User.hasMany(models.Order, {
//       foreignKey: 'userId',
//       as: 'orders'
//     });

//     models.Order.belongsTo(models.User, {
//       foreignKey: 'userId',
//       as: 'user'
//     });

//     // Sync models to replica (read-only)
//     Object.keys(models).forEach(modelName => {
//       const model = models[modelName];
//       replicaDb.models[modelName] = model;
//     });

//     logger.info('✅ Models initialized successfully');

//     return models;
//   } catch (error) {
//     logger.error('❌ Model initialization failed:', error);
//     throw error;
//   }
// };

// // Initialize models on module load
// initializeModels();

// module.exports = models;