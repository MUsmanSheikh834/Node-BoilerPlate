const path = require('path');

module.exports = {
  apps: [
    {
      name: 'app',
      script: './src/server.js',
      // LEGACY: instances: 4,
      // PM2_INSTANCES: a number or 'max' (all CPU cores)
      instances: process.env.PM2_INSTANCES || 'max',
      exec_mode: 'cluster',
      env: {
        NODE_ENV: 'production',
        PORT: 3000
      },
      // LEGACY: error_file: './logs/err.log', out_file: './logs/out.log', log_file: './logs/combined.log' (relative to the cwd)
      // Absolute paths under the repo's logs/ so they do not depend on where pm2 is started
      error_file: path.join(__dirname, 'logs', 'err.log'),
      out_file: path.join(__dirname, 'logs', 'out.log'),
      log_file: path.join(__dirname, 'logs', 'combined.log'),
      time: true,
      max_memory_restart: '1G',
      watch: false,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 4000
    }
  ]
};