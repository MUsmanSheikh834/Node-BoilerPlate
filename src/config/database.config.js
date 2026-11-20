const { Sequelize } = require('sequelize');
const { logger } = require('../utils/logger');
const { metrics } = require('../monitoring/prometheus')

let masterDb = null;
let replicaDb = null;

const createConnection = (config, name) => {
  const sequelize = new Sequelize({
    host: config.host,
    port: config.port,
    username: config.username,
    password: config.password,
    database: config.database,
    dialect: 'postgres',
    logging: process.env.DB_LOGGING === 'true' ? (msg) => logger.debug(`[${name}] ${msg}`) : false,
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000
    },
    retry: {
      max: 3,
      match: [
        Sequelize.ConnectionError,
        Sequelize.ConnectionTimedOutError,
        Sequelize.TimeoutError
      ]
    }
  });

  // sequelize.addHook('afterQuery', (options, query) => {
  //   const duration = options.queryTime; // Time in milliseconds
  //   const queryType = query.type.toLowerCase(); // SELECT, INSERT, etc.
  //   const modelName = query.model?.name || 'unknown';
    
  //   metrics.recordDbQuery(
  //     queryType,
  //     modelName,
  //     duration,
  //     name.toLowerCase() // 'master' or 'replica'
  //   );
  // });

  sequelize.addHook('afterQuery', (options, query) => {
  try {
    // Safely get query duration (fallback to manual timing if needed)
    const duration = options.queryTime || (options.queryEndTime - options.queryStartTime) || 0;

    let queryType = options.type.toLowerCase();

    let modelName = options.tableName ? options.tableName : options.tableNames;

    // Record metrics
    metrics.recordDbQuery(
      queryType,
      modelName,
      duration,
      name.toLowerCase() // 'master' or 'replica'
    );
    
  } catch (error) {
      logger.error('Failed to record DB metrics:', error);
      metrics.recordDbQuery(
        'unknown',
        'unknown',
        0,
        name.toLowerCase()
      );
    }
  });

  return sequelize;
};

const initializeDatabase = async () => {
  try {
    // Master database configuration
    const masterConfig = {
      host: process.env.DB_MASTER_HOST,
      port: process.env.DB_MASTER_PORT,
      username: process.env.DB_MASTER_USERNAME,
      password: process.env.DB_MASTER_PASSWORD,
      database: process.env.DB_MASTER_DATABASE
    };

    // Replica database configuration
    const replicaConfig = {
      host: process.env.DB_REPLICA_HOST,
      port: process.env.DB_REPLICA_PORT,
      username: process.env.DB_REPLICA_USERNAME,
      password: process.env.DB_REPLICA_PASSWORD,
      database: process.env.DB_REPLICA_DATABASE
    };

    // Create connections
    masterDb = createConnection(masterConfig, 'MASTER');
    replicaDb = createConnection(replicaConfig, 'REPLICA');

    // Test connections
    await masterDb.authenticate();
    logger.info('✅ Master database connected');

    await replicaDb.authenticate();
    logger.info('✅ Replica database connected');

    // Sync models (only on master in development)
    if (process.env.NODE_ENV === 'development') {
      await masterDb.sync({ alter: true });
      logger.info('✅ Database models synchronized');
    }

  } catch (error) {
    logger.error('❌ Database connection failed:', error);
    throw error;
  }
};

const getDatabase = (operation = 'read') => {
  const writeOperations = ['create', 'update', 'delete', 'upsert', 'bulkCreate', 'bulkUpdate', 'bulkDelete', 'write'];
  const isWrite = writeOperations.includes(operation);

  return isWrite ? masterDb : replicaDb;
};

const transaction = async (callback) => {
  const t = await masterDb.transaction();

  try {
    const result = await callback(t);
    await t.commit();
    return result;
  } catch (error) {
    await t.rollback();
    throw error;
  }
};

module.exports = {
  initializeDatabase,
  getDatabase,
  transaction,
  masterDb,
  replicaDb
};