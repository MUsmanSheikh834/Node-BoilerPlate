const { Sequelize } = require('sequelize');
const { logger } = require('../logger/logger');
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
    logging: process.env.DB_LOGGING === 'true' ? (msg) => logger.debug({ db: name }, msg) : false,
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

  sequelize.addHook('afterQuery', (options, _query) => {
  try {
    // Safely get query duration (fallback to manual timing if needed)
    const duration = options.queryTime || (options.queryEndTime - options.queryStartTime) || 0;

    const queryType = String(options.type || 'unknown').toLowerCase();

    // prom-client labels must be scalar; tableNames is an array
    const tableName = options.tableName || options.tableNames;
    const modelName = Array.isArray(tableName) ? tableName.join(',') : (tableName || 'unknown');

    // Record metrics
    metrics.recordDbQuery(
      queryType,
      modelName,
      duration,
      name.toLowerCase() // 'master' or 'replica'
    );
    
  } catch (error) {
      logger.debug({ err: error }, 'Failed to record DB metrics');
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
    // Replica database configuration (every DB_REPLICA_* falls back to the master value,
    // so a single-database setup only needs DB_MASTER_*)
    const replicaConfig = {
      host: process.env.DB_REPLICA_HOST || masterConfig.host,
      port: process.env.DB_REPLICA_PORT || masterConfig.port,
      username: process.env.DB_REPLICA_USERNAME || masterConfig.username,
      password: process.env.DB_REPLICA_PASSWORD || masterConfig.password,
      database: process.env.DB_REPLICA_DATABASE || masterConfig.database
    };

    // Create connections
    masterDb = createConnection(masterConfig, 'MASTER');
    replicaDb = createConnection(replicaConfig, 'REPLICA');

    // Test connections
    await masterDb.authenticate();
    logger.info('✅ Master database connected');

    await replicaDb.authenticate();
    logger.info('✅ Replica database connected');

    // Sync models: the single, DB_SYNC-gated sync lives in models/index.js (DB_SYNC=true/false overrides;
    // default on only in development). This unconditional sync is kept for reference but is disabled so that
    // only one sync runs.
    // LEGACY: superseded by initializeModels() in src/models/index.js
    // // Sync models (only on master in development)
    // if (process.env.NODE_ENV === 'development') {
    //   await masterDb.sync({ alter: true });
    //   logger.info('✅ Database models synchronized');
    // }
    // END LEGACY

  } catch (error) {
    logger.error({ err: error }, '❌ Database connection failed');
    // Don't leave open pools behind when boot fails half-way
    await Promise.allSettled([masterDb?.close(), replicaDb?.close()]);
    throw error;
  }
};

const getDatabase = (operation = 'read') => {
  const writeOperations = ['create', 'update', 'delete', 'upsert', 'bulkCreate', 'bulkUpdate', 'bulkDelete', 'write'];
  const isWrite = writeOperations.includes(operation);

  return isWrite ? masterDb : replicaDb;
};

const transaction = async (callback) => {
  if (!masterDb) throw new Error('Database not initialized');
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
  // getters: the connections are created in initializeDatabase(), after this module is first required
  get masterDb() { return masterDb; },
  get replicaDb() { return replicaDb; }
};