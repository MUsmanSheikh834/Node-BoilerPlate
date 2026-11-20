const path = require('path');
require('dotenv').config();

const { createApp } = require('./app');
const { logger } = require('./utils/logger');
const { getDatabase, initializeDatabase } = require('./config/database.config');
const { initializeCache, getRedis } = require('./config/cache.config');
const { initializeQueues, gracefulShutdown: gracefulShutdownQueues } = require('./config/queue.config');
const { loadDependencies } = require('./di');
const { startGrpcServer } = require('./edge/grpc/server');
// const { startMqttClient } = require('./edge/mqtt/client');
const { setupPrometheus } = require('./monitoring/prometheus');

let app = null;
let shuttingDown = false;

const shutdown = async (reason, exitCode = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${reason}, shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  const steps = [
    ['socket.io', () => app?.io && new Promise((resolve) => app.io.close(resolve))],
    ['http server', () => app?.close()],
    ['queues', () => gracefulShutdownQueues()],
    ['redis', () => getRedis()?.quit()],
    ['database (write)', () => getDatabase('write')?.close()],
    ['database (read)', () => getDatabase('read')?.close()],
  ];

  for (const [name, fn] of steps) {
    try {
      await fn();
    } catch (error) {
      exitCode = 1;
      logger.error({ err: error }, `Error closing ${name}`);
    }
  }

  process.exit(exitCode);
};

const startServer = async () => {
  try {
    logger.info('🚀 Starting Enterprise Node.js Application...');

    // Initialize infrastructure
    logger.info('📦 Initializing infrastructure...');
    await initializeDatabase();
    await initializeCache();
    await initializeQueues();

    // Load dependencies
    logger.info('🔧 Loading dependencies...');
    const container = await loadDependencies(getDatabase('write'), getDatabase());

    // Setup monitoring
    logger.info('📊 Setting up monitoring...');
    setupPrometheus();

    // Create Fastify app
    logger.info('🌐 Creating Fastify application...');
    app = await createApp(container);

    // Start edge handlers
    logger.info('🔌 Starting edge handlers...');
    await startGrpcServer(container, app.jwt);
    // await startMqttClient(container);

    // Start HTTP server
    const port = process.env.PORT || 7000;
    await app.listen({ port, host: '0.0.0.0' });

    logger.info(`✅ Server running on port ${port}`);
    logger.info(`📚 API Documentation: http://localhost:${port}/documentation`);
    logger.info(`📊 Metrics: http://localhost:${port}/metrics`);

    // Graceful shutdown
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (error) {
    logger.error({ err: error }, 'Failed to start server');
    process.exit(1);
  }
};

// Handle unhandled rejections
process.on('unhandledRejection', (err) => {
  logger.error({ err }, 'Unhandled rejection');
  shutdown('unhandledRejection', 1);
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  logger.error({ err }, 'Uncaught exception');
  shutdown('uncaughtException', 1);
});

// Start the server
startServer();