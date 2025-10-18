const path = require('path');
const mode = process.env.NODE_ENV || 'development'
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
const { monitoring } = require('./config/appConfig');
const { initializeFirebase } = require('./config/firebase.config');



const startServer = async () => {
  try {
    logger.info('� Statrting Enterprise Node.js Application...');

    // Initialize infrastructure
    logger.info('📦 Initializing infrastructure...');
    await initializeDatabase();
    await initializeCache();
    initializeFirebase();
    await initializeQueues();

    // Initialize email transporter
    logger.info('📧 Initializing email transporter...');
    const { initialize } = require('./config/emailTransporter.config');
    initialize();

    const envVars = ["DB_MASTER_HOST", "DB_MASTER_PORT", "DB_MASTER_USERNAME", "DB_MASTER_PASSWORD", "DB_MASTER_DATABASE", "DB_REPLICA_HOST", "DB_REPLICA_PORT", "DB_REPLICA_USERNAME", "DB_REPLICA_PASSWORD", "DB_REPLICA_DATABASE", "RABBITMQ_URL", "JWT_SECRET", "NODE_ENV", "SPECIAL_SOCKET_TOKEN", "SMTP_HOST", "SMTP_PORT", "NODE_MAILER_USER", "NODE_MAILER_PASSWORD", "OTP_EXPIRATION_MS", "OTP_EXPIRATION_S", "AI_USER_ID", "AI_DISPLAY_NAME", "ORGANIZATION_ID", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "GEMINI_API_KEY", "CURRENT_MODEL", "OPENAI_MODEL", "GEMINI_MODEL", "DEEPSEEK_MODEL", "ASSISTANT_PROMPT", "ASSISTANT_PROMPT_END", "CHAT_SPECIFIC_PROMPT", "SUMMARY_SPECIFIC_PROMPT", "REDIS_CLUSTER_NODES", "REDIS_PREFIX", "BLOCK_LOGIN_TILL_MS", "AWS_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "S3_BUCKET", "PORT"];

    logger.info('****** Environment variables *******');
    envVars.forEach(varName => logger.info(`${varName}: ${process.env[varName]} `))

    // Load dependencies
    logger.info('🔧 Loading dependencies...');
    const container = await loadDependencies();
    globalContainer = container; // Store reference for error handlers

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
    const conversationMediator = container.resolve('conversationMediator');
    await consumeFromRabbit('service:notification.message', generateMessageNotification)

    await consumeFromRabbit('service.internalProcessing', conversationMediator.handleInternalProcessing)
    await consumeFromRabbit('service.crew-response', async (message) => {
      try {
        const { purpose, data: payload } = JSON.parse(message);
        logger.info('crew-response event received for ' + purpose)

        const actions = {
          process_message: async () => conversationMediator.handleCrewResponse(payload),
          provide_ideation: async () => conversationMediator.handleInternalProcessing({ purpose: 'ideation-message', data: { eventName: 'service:ideation-message', ...payload } }),
          provide_summary: async () => conversationMediator.handleInternalProcessing({ purpose: 'summary-message', data: { eventName: 'service:summary-message', ...payload } }),
          provide_ora: async () => conversationMediator.handleInternalProcessing({ purpose: 'ai-chat-processing', data: { eventName: 'service:message', ...payload } }),
          ity_thinking: async () => conversationMediator.showItyThinking(payload)
        }

        if (!actions[purpose]) {
          logger.error(`Unknown purpose: ${purpose} in crew-response event`);
          return;
        }

        logger.info('crew-response event delegated for ' + purpose)
        await actions[purpose]()

      } catch (error) {
        logger.error('Error in processing crew-response event' + error)
      }
    })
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

    // Handle unhandled rejections
    process.on('unhandledRejection', async (err) => {
      logger.error(`Unhandled rejection: ${err}`);

      if (monitoring?.alert?.enabled && container) {
        try {
          // Check if emailTransporter is available
          if (container.resolve('emailTransporter')) {
            const notificationStrategy = container.resolve('notificationStrategy');
            await notificationStrategy.sendServerAlert(err.message || err.toString(), process.env.CRASH_ALERT_EMAIL);
          }
        } catch (alertError) {
          logger.error('Failed to send alert email:', alertError);
        }
      }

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

      if (monitoring?.alert?.enabled && container) {
        try {
          // Check if emailTransporter is available
          if (container.resolve('emailTransporter')) {
            const notificationStrategy = container.resolve('notificationStrategy');
            await notificationStrategy.sendServerAlert(err.message || err.toString(), process.env.CRASH_ALERT_EMAIL);
          }
        } catch (alertError) {
          logger.error('Failed to send alert email:', alertError);
        }
      }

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

  } catch (error) {
    logger.error('Failed to start server:', error);
    console.error('Failed to start server', error)
    process.exit(1);
  }
};



// Start the server
startServer();