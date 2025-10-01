const { logger } = require('../utils/logger');

let modelsCache = null;

const loadModels = sequelize => {
  const models = {}
  const modelNames = ['organization', 'user', 'conversation', 'message', 'conversationParticipant', 'messageRead', 'messageAttachment', 'threads', 'drafts', 'saved', 'emoji', 'messageAssociation', 'pinMessage', 'userDevice']
  const totalModels = modelNames.length;
  let currentIndex = 1;

  for (const model of modelNames) {
    const [firstWord, ...other] = model
    const titledCase = [firstWord.toUpperCase(), ...other].join('')
    const modelGenerator = require(`./${model}.model`)
    logger.debug(`Defining ${titledCase} model (${currentIndex++}/${totalModels}) ...`)
    models[titledCase] = modelGenerator(sequelize);
  }
  return models;
}

const loadMasterModels = (masterDb) => {
  try {
    logger.debug('Loading Master Models ...');
    return loadModels(masterDb);
  } catch (error) {
    logger.error('Failed to load master models ' + error)
  }
}

const loadReplicaModels = (replicaDb) => {
  try {
    logger.debug('Loading Replica Models ...');
    return loadModels(replicaDb);
  } catch (error) {
    logger.error('Failed to load replica models ' + error)
  }
}

const defineAssociations = models => {

  logger.debug('Defining associaitions')
  //defining the associations
  models.Organization.hasMany(models.User, { foreignKey: 'organizationId', as: 'users' })
  models.User.belongsTo(models.Organization, { foreignKey: 'organizationId', as: 'organization' })

  models.Organization.hasMany(models.Conversation, { foreignKey: 'organizationId', as: 'conversations' })
  models.Conversation.belongsTo(models.Organization, { foreignKey: 'organizationId', as: 'organization' })
  models.Conversation.belongsTo(models.User, { foreignKey: 'createdBy', as: 'creator' })
  models.Conversation.hasMany(models.Message, { foreignKey: 'conversationId', as: 'messages' })

  models.Conversation.hasMany(models.ConversationParticipant, { foreignKey: 'conversationId', as: 'members' })
  models.ConversationParticipant.belongsTo(models.Conversation, { foreignKey: 'conversationId' })
  models.User.hasMany(models.ConversationParticipant, { foreignKey: 'userId' })
  models.ConversationParticipant.belongsTo(models.User, { foreignKey: 'userId', as: 'members' })

  models.Conversation.belongsToMany(models.User, { through: models.ConversationParticipant })
  models.User.belongsToMany(models.Conversation, { through: models.ConversationParticipant })



  models.Message.belongsTo(models.Conversation, { foreignKey: 'conversationId', as: 'conversation' })
  models.Message.belongsTo(models.User, { foreignKey: 'senderId', as: 'sender' })
  models.Message.belongsTo(models.User, { foreignKey: 'receiverId', as: 'receiver' })
  models.Message.hasMany(models.Message, { foreignKey: 'parentMessageId', as: 'threads' })
  models.Message.hasMany(models.Message, { foreignKey: 'rootMessageId', as: 'rootThreads' })
  models.Message.belongsTo(models.Message, { foreignKey: 'rootMessageId', as: 'rootMessage' })
  models.Message.belongsTo(models.Message, { foreignKey: 'parentMessageId', as: 'parentMessage' })
  models.User.hasMany(models.Message, { foreignKey: 'senderId', as: 'sentMessages' })
  models.User.hasMany(models.Message, { foreignKey: 'receiverId', as: 'receivedMessages' })

  models.Message.hasMany(models.MessageRead, { foreignKey: 'messageId' })
  models.MessageRead.belongsTo(models.Message, { foreignKey: 'messageId', as: 'message' })
  models.User.hasMany(models.MessageRead, { foreignKey: 'userId', as: 'read' })
  models.MessageRead.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })

  models.Message.hasMany(models.MessageAssociation, { foreignKey: 'messageId', as: 'reaction' })
  models.User.hasMany(models.MessageAssociation, { foreignKey: 'userId', as: 'reaction' })
  models.MessageAssociation.belongsTo(models.Message, { foreignKey: 'messageId', as: 'message' })
  models.MessageAssociation.belongsTo(models.User, { foreignKey: 'userId', as: 'reactedUser' })
  models.MessageAssociation.belongsTo(models.Emoji, { foreignKey: 'emoji', as: 'emojiDetails' })
  models.Emoji.hasMany(models.MessageAssociation, { foreignKey: 'emoji' })

  models.Message.hasMany(models.MessageAttachment, { foreignKey: 'messageId', as: 'attachments' })
  models.MessageAttachment.belongsTo(models.Message, { foreignKey: 'messageId', as: 'message' })

  models.Message.hasMany(models.Drafts, { foreignKey: 'messageId', as: 'draft' })
  models.Message.hasMany(models.Saved, { foreignKey: 'messageId', as: 'saved' })
  models.Message.hasMany(models.Threads, { foreignKey: 'messageId', as: 'thread' })
  models.Drafts.belongsTo(models.Message, { foreignKey: 'messageId', as: 'message' })
  models.Saved.belongsTo(models.Message, { foreignKey: 'messageId', as: 'message' })
  models.Threads.belongsTo(models.Message, { foreignKey: 'messageId', as: 'message' })

  models.User.hasMany(models.Drafts, { foreignKey: 'userId', as: 'draft' })
  models.User.hasMany(models.Saved, { foreignKey: 'userId', as: 'saved' })
  models.User.hasMany(models.Threads, { foreignKey: 'userId', as: 'thread' })
  models.Drafts.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })
  models.Saved.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })
  models.Threads.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })

  models.Conversation.hasOne(models.Drafts, { foreignKey: 'conversationId', as: 'draft' })
  models.Conversation.hasMany(models.Saved, { foreignKey: 'conversationId', as: 'saved' })
  models.Conversation.hasMany(models.Threads, { foreignKey: 'conversationId', as: 'thread' })
  models.Drafts.belongsTo(models.Conversation, { foreignKey: 'conversationId', as: 'conversation' })
  models.Saved.belongsTo(models.Conversation, { foreignKey: 'conversationId', as: 'conversation' })
  models.Threads.belongsTo(models.Conversation, { foreignKey: 'conversationId', as: 'conversation' })

  models.PinMessage.belongsTo(models.Message, { foreignKey: 'messageId', as: 'message' })
  models.PinMessage.belongsTo(models.Conversation, { foreignKey: 'conversationId', as: 'conversation' })
  models.PinMessage.belongsTo(models.User, { foreignKey: 'pinnedBy', as: 'pinner' })
  models.Conversation.hasMany(models.PinMessage, { foreignKey: 'conversationId', as: 'pinMessages' })
  models.User.hasMany(models.PinMessage, { foreignKey: 'pinnedBy', as: 'pinnedMessages' })
  models.Message.hasMany(models.PinMessage, { foreignKey: 'messageId' })

  models.User.hasMany(models.UserDevice, { foreignKey: 'userId', as: 'devices' })
  models.UserDevice.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })

}

const loadModelsInDb = models => {
  async function syncModels() {
    for (const model in models) {
      await models[model].sync({ alter: true })
    }
    logger.info('In the development phase, models synced')
  }

  if (process.env.NODE_ENV === 'development') syncModels();
  else logger.warn("Models should be synced separately")
}

const initializeModels = ({ getDatabase }, options = {}) => {
  // Return cached models if already initialized
  if (modelsCache && !options.skipCache) {
    logger.debug('📋 Returning cached models');
    return modelsCache;
  }

  try {
    logger.info('🗃️ Initializing models...');

    // Validate database connections
    if (!getDatabase('write') || !getDatabase('read')) {
      throw new Error('Database connection not available');
    }

    const models = { masterModels: loadMasterModels(getDatabase('write')), replicaModels: loadReplicaModels(getDatabase('read')) }
    Object.values(models).forEach(value => defineAssociations(value))

    // Cache the models
    modelsCache = models;

    loadModelsInDb(models.masterModels);

    logger.info(`✅ Models initialized successfully)`);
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
