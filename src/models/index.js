const { logger } = require("../utils/logger");

let modelsCache = null;

const loadModels = (sequelize) => {
  const models = {};
  const modelNames = [
    "user",
    "userDevice",
    "order",
    "category",
    
  ];
  const totalModels = modelNames.length;
  let currentIndex = 1;

  for (const model of modelNames) {
    const [firstWord, ...other] = model;
    const titledCase = [firstWord.toUpperCase(), ...other].join("");
    const modelGenerator = require(`./${model}.model`);
    logger.debug(
      `Defining ${titledCase} model (${currentIndex++}/${totalModels}) ...`,
    );
    models[titledCase] = modelGenerator(sequelize);
  }
  return models;
};

const loadMasterModels = (masterDb) => {
  try {
    logger.debug("Loading Master Models ...");
    return loadModels(masterDb);
  } catch (error) {
    logger.error("Failed to load master models " + error);
  }
};

const loadReplicaModels = (replicaDb) => {
  try {
    logger.debug("Loading Replica Models ...");
    return loadModels(replicaDb);
  } catch (error) {
    logger.error("Failed to load replica models " + error);
  }
};

const defineAssociations = (models) => {
  logger.debug("Defining associaitions");
  //defining the associations
  models.User.hasMany(models.Order, {
    foreignKey: "userId",
    as: "orders",
  });

  models.Order.belongsTo(models.User, {
    foreignKey: "userId",
    as: "user",
  });

  models.User.hasMany(models.UserDevice, {
    foreignKey: "userId",
    as: "devices",
  });
  models.UserDevice.belongsTo(models.User, {
    foreignKey: "userId",
    as: "user",
  });
};

const loadModelsInDb = (models) => {
  async function syncModels() {
    for (const model in models) {
      await models[model].sync({ alter: true });
    }
    logger.info("In the development phase, models synced");
  }

  if (process.env.NODE_ENV === "development") syncModels();
  else logger.warn("Models should be synced separately");
};

const initializeModels = ({ getDatabase }, options = {}) => {
  // Return cached models if already initialized
  if (modelsCache && !options.skipCache) {
    logger.debug("📋 Returning cached models");
    return modelsCache;
  }

  try {
    logger.info("🗃️ Initializing models...");

    // Validate database connections
    if (!getDatabase("write") || !getDatabase("read")) {
      throw new Error("Database connection not available");
    }

    const models = {
      masterModels: loadMasterModels(getDatabase("write")),
      replicaModels: loadReplicaModels(getDatabase("read")),
    };
    Object.values(models).forEach((value) => defineAssociations(value));

    // Cache the models
    modelsCache = models;

    loadModelsInDb(models.masterModels);

    logger.info(`✅ Models initialized successfully)`);
    return models;
  } catch (error) {
    logger.error("❌ Model initialization failed:", error);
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
    throw new Error(
      `Model '${modelName}' not found. Available models: ${Object.keys(models).join(", ")}`,
    );
  }

  return models[modelName];
};

/**
 * Clear models cache (useful for testing)
 */
const clearModelsCache = () => {
  modelsCache = null;
  logger.debug("🗑️ Models cache cleared");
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
    associations: {},
  };

  // Get association info
  Object.entries(modelsCache).forEach(([name, model]) => {
    stats.associations[name] = {
      hasMany: Object.keys(model.associations).filter(
        (key) => model.associations[key].associationType === "HasMany",
      ),
      belongsTo: Object.keys(model.associations).filter(
        (key) => model.associations[key].associationType === "BelongsTo",
      ),
    };
  });

  return stats;
};

module.exports = {
  initializeModels,
  getModel,
  clearModelsCache,
  getModelStats,
};
