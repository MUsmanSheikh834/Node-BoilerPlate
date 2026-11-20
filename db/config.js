require('dotenv').config();

// Same DB_MASTER_* variables as src/config/database.config.js (migrations run on the master).
const config = {
  username: process.env.DB_MASTER_USERNAME,
  password: process.env.DB_MASTER_PASSWORD,
  database: process.env.DB_MASTER_DATABASE,
  host: process.env.DB_MASTER_HOST,
  port: process.env.DB_MASTER_PORT,
  dialect: 'postgres'
};

module.exports = { development: config, test: config, production: config };
