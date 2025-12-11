const { logger } = require("../utils/logger");
const fs = require('fs');
const path = require('path');

let modelsCache = null;

const loadModelsByFile = () => {
  const models = {};
  const files = fs.readdirSync(__dirname);
  // Filter only *.model.js files
  const modelFiles = files.filter((file) => file.endsWith(".model.js"));
  for (const file of modelFiles) {
    const filePath = path.join(__dirname, file);
    const baseName = file.replace(".model.js", "");
    const titledCase = baseName
      .split(/[^a-zA-Z0-9]/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join("");
    // Expected export: defineUserModel, defineUserRoleModel
    // const functionName = `define${titledCase}Model`;
    const modelGenerator = require(filePath);
    if (typeof modelGenerator !== "function") {
      logger.warn(`⚠️ Skipping ${file}: Export is not a function.`);
      continue;
    }
    models[titledCase] = modelGenerator(sequelize);
  }
  return models;
};

// const loadModels = (sequelize) => {
//   const models = {};
//   const modelNames = ["user", "userDevice", "order"];
//   const totalModels = modelNames.length;
//   let currentIndex = 1;

//   for (const model of modelNames) {
//     const [firstWord, ...other] = model;
//     const titledCase = [firstWord.toUpperCase(), ...other].join("");
//     const modelGenerator = require(`./${model}.model`);
//     logger.debug(
//       `Defining ${titledCase} model (${currentIndex++}/${totalModels}) ...`
//     );
//     models[titledCase] = modelGenerator(sequelize);
//   }
//   return models;
// };

const loadMasterModels = (masterDb) => {
  try {
    logger.debug("Loading Master Models ...");
    return loadModelsByFile(masterDb);
  } catch (error) {
    logger.error("Failed to load master models " + error);
  }
};

const loadReplicaModels = (replicaDb) => {
  try {
    logger.debug("Loading Replica Models ...");
    return loadModelsByFile(replicaDb);
  } catch (error) {
    logger.error("Failed to load replica models " + error);
  }
};

const defineAssociations = (models) => {
  logger.debug("Defining associations");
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
      `Model '${modelName}' not found. Available models: ${Object.keys(
        models
      ).join(", ")}`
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
        (key) => model.associations[key].associationType === "HasMany"
      ),
      belongsTo: Object.keys(model.associations).filter(
        (key) => model.associations[key].associationType === "BelongsTo"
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
