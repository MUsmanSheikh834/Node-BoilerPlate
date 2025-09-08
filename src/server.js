const path = require('path');
require('dotenv').config({
  path: process.env.NODE_ENV === 'production' ? '.env.production' : '.env.development'
});

const { createApp } = require('./app');
const { logger } = require('./utils/logger');
const { initializeDatabase, closeDBConnection } = require('./config/database.config');
const { initializeCache, closeRedis } = require('./config/cache.config');
const { initializeQueues, closeRabbitMQ } = require('./config/queue.config');
const { loadDependencies } = require('./di');
const { startGrpcServer } = require('./edge/grpc/server');
// const { startMqttClient } = require('./edge/mqtt/client');
const { setupPrometheus } = require('./monitoring/prometheus');
const { monitoring } = require('./config/app.config');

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
    const container = await loadDependencies();

    // Setup monitoring
    logger.info('📊 Setting up monitoring...');
    setupPrometheus();

    // Create Fastify app
    logger.info('🌐 Creating Fastify application...');
    const app = await createApp(container);

    // Start edge handlers
    logger.info('🔌 Starting edge handlers...');
    await startGrpcServer(container, app.jwt);
    // await startMqttClient(container);

    // register the handler for notifications (updating the home screen for now)
    logger.info('Registering the notification handler')
    const { consumeFromRabbit } = container.resolve('queue');
    const { generateMessageNotification } = container.resolve('notificationCallerStrategy');
    await consumeFromRabbit('service:notification.message', async data => await generateMessageNotification({ data, conversationRepository: container.resolve('conversationRepository'), io: app.io }))

    // Start HTTP server
    const port = process.env.PORT || 7000;
    await app.listen({ port, host: '0.0.0.0' });

    logger.info(`✅ Server running on port ${port}`);
    logger.info(`📚 API Documentation: http://localhost:${port}/documentation`);
    logger.info(`📊 Metrics: http://localhost:${port}/metrics`);

    // Graceful shutdown
    const gracefulShutdown = async (signal) => {
      logger.info(`${signal} received, shutting down gracefully...`);

      await Promise.race([
        Promise.allSettled([
          closeDBConnection(),
          closeRedis(),
          closeRabbitMQ()
        ]),
        new Promise(resolve => setTimeout(resolve, 10000)) // 10 second timeout
      ]);

      await app.close();
      process.exit(0);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  } catch (error) {
    logger.error('Failed to start server:', error);
    console.error('Failed to start server', error)
    process.exit(1);
  }
};

// Handle unhandled rejections
process.on('unhandledRejection', async (err) => {
  const { sendAlertEmail } = require('./helpers/email.helper');
  logger.error(`Unhandled rejection: ${err}`);

  if (monitoring?.alert?.enabled) await sendAlertEmail(process.env.CRASH_ALERT_EMAIL, err);

  await Promise.race([
    Promise.allSettled([
      closeDBConnection(),
      closeRedis(),
      closeRabbitMQ()
    ]),
    new Promise(resolve => setTimeout(resolve, 10000)) // 10 second timeout
  ]);

  process.exit(1);
});

// Handle uncaught exceptions
process.on('uncaughtException', async (err) => {
  logger.error(`Uncaught exception:, ${err}`);
  const { sendAlertEmail } = require('./helpers/email.helper');
  if (monitoring?.alert?.enabled) await sendAlertEmail(process.env.CRASH_ALERT_EMAIL, err);

  await Promise.race([
    Promise.allSettled([
      closeDBConnection(),
      closeRedis(),
      closeRabbitMQ()
    ]),
    new Promise(resolve => setTimeout(resolve, 10000)) // 10 second timeout
  ]);
  process.exit(1);
});

// Start the server
startServer();