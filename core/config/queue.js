const amqp = require('amqplib');
const { Kafka } = require('kafkajs');
const { logger } = require('../logger/logger');

let rabbitConnection = null;
let rabbitChannel = null;
let kafkaProducer = null;
let kafkaConsumer = null;
let kafkaAdmin = null;
let shuttingDown = false;
let rabbitReconnectTimer = null;
// Consumers registered through consumeFromRabbit, re-subscribed after a reconnect (a new channel has no consumers)
const rabbitConsumers = [];
let rabbitReconnectAttempts = 0;

const RABBIT_MAX_RECONNECT_DELAY = 30000;

const initializeQueues = async () => {
  await initializeRabbitMQ();
  await initializeKafka();
};

// Re-establish the RabbitMQ connection with exponential backoff after an unexpected close
const scheduleRabbitReconnect = () => {
  if (shuttingDown || rabbitReconnectTimer) return;

  rabbitReconnectAttempts += 1;
  const delay = Math.min(1000 * 2 ** (rabbitReconnectAttempts - 1), RABBIT_MAX_RECONNECT_DELAY);
  logger.warn({ attempt: rabbitReconnectAttempts, delay }, 'Scheduling RabbitMQ reconnect');

  rabbitReconnectTimer = setTimeout(async () => {
    rabbitReconnectTimer = null;
    try {
      await initializeRabbitMQ();
    } catch (error) {
      logger.error({ err: error }, 'RabbitMQ reconnect failed');
      scheduleRabbitReconnect();
    }
  }, delay);
  rabbitReconnectTimer.unref();
};

const initializeRabbitMQ = async () => {
  try {
    // Connect to RabbitMQ
    const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost');

    // Attach handlers immediately: an 'error' event without a listener would crash the process
    connection.on('error', (err) => {
      logger.error({ err }, 'RabbitMQ connection error');
    });

    connection.on('close', () => {
      if (rabbitConnection !== connection) return;
      logger.warn('RabbitMQ connection closed');
      rabbitConnection = null;
      rabbitChannel = null;
      scheduleRabbitReconnect();
    });

    rabbitConnection = connection;
    rabbitChannel = await rabbitConnection.createChannel();

    // A channel error (e.g. publishing to a missing exchange) closes the channel and emits 'error'
    rabbitChannel.on('error', (err) => {
      logger.error({ err }, 'RabbitMQ channel error');
    });

    // Set prefetch for fair dispatch
    await rabbitChannel.prefetch(1);

    // Create exchanges
    await rabbitChannel.assertExchange('events', 'topic', { durable: true });
    await rabbitChannel.assertExchange('dlx', 'topic', { durable: true });

    // Create queues
    const queues = [
      { name: 'user.events', routingKey: 'user.*' },
      { name: 'order.events', routingKey: 'order.*' },
      { name: 'notification.events', routingKey: 'notification.*' }
    ];

    for (const queue of queues) {
      await rabbitChannel.assertQueue(queue.name, {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': 'dlx',
          'x-message-ttl': 3600000 // 1 hour
        }
      });
      await rabbitChannel.bindQueue(queue.name, 'events', queue.routingKey);
    }

    // Create dead letter queue
    await rabbitChannel.assertQueue('dlq', { durable: true });
    await rabbitChannel.bindQueue('dlq', 'dlx', '#');

    rabbitReconnectAttempts = 0;
    logger.info('✅ RabbitMQ connected and configured');

    // Empty on first boot; after a reconnect this restores the consumers lost with the old channel
    for (const { queue, callback } of rabbitConsumers) {
      try {
        await subscribeRabbitConsumer(queue, callback);
      } catch (err) {
        logger.error({ err, queue }, 'Failed to re-subscribe RabbitMQ consumer');
      }
    }
    if (rabbitConsumers.length) logger.info({ count: rabbitConsumers.length }, 'RabbitMQ consumers re-subscribed');
    // LEGACY (old code): Handle connection events
  } catch (error) {
    logger.error({ err: error }, '❌ RabbitMQ initialization failed');
    throw error;
  }
};

const checkAndCreateKafkaTopics = async (admin, topics) => {
  try {
    logger.info('🔍 Checking existing Kafka topics...');

    // List existing topics
    const existingTopics = await admin.listTopics();
    logger.info(`📋 Existing topics: ${existingTopics.join(', ')}`);

    // Determine which topics need to be created
    const topicsToCreate = topics.filter(topic => !existingTopics.includes(topic));

    if (topicsToCreate.length > 0) {
      logger.info(`🆕 Creating missing topics: ${topicsToCreate.join(', ')}`);

      const topicConfigs = topicsToCreate.map(topic => ({
        topic,
        numPartitions: 3, // Configurable
        replicationFactor: 1, // Should be 3 in production
        configEntries: [
          {
            name: 'cleanup.policy',
            value: 'delete'
          },
          {
            name: 'retention.ms',
            value: '604800000' // 7 days
          }
        ]
      }));

      const createResult = await admin.createTopics({
        topics: topicConfigs,
        waitForLeaders: true,
        timeout: 30000
      });

      if (createResult) {
        logger.info('✅ Topics created successfully');
      }
    } else {
      logger.info('✅ All required topics already exist');
    }

    return existingTopics.concat(topicsToCreate);
  } catch (error) {
    logger.error({ err: error }, '❌ Error managing Kafka topics');
    throw error;
  }
};

const waitForKafkaHealth = async (admin, maxRetries = 10) => {
  for (let i = 0; i < maxRetries; i++) {
    try {
      await admin.listTopics();
      logger.info('✅ Kafka cluster is healthy');
      return true;
    } catch (_error) {
      logger.warn(`⏳ Waiting for Kafka cluster... (attempt ${i + 1}/${maxRetries})`);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
  throw new Error('Kafka cluster health check failed');
};

const initializeKafka = async () => {
  try {
    const brokers = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',').map(b => b.trim());
    if (!brokers.length) {
      throw new Error('No Kafka brokers specified in KAFKA_BROKERS');
    }

    logger.info(`🔌 Connecting to Kafka brokers: ${brokers.join(', ')}`);

    const kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'app-client',
      brokers,
      connectionTimeout: 15000,
      requestTimeout: 30000,
      retry: {
        initialRetryTime: 3000,
        retries: 8,
        factor: 2,
        multiplier: 1.5,
        maxRetryTime: 30000,
      },
      logLevel: 4, // INFO level
    });

    // Create admin client for topic management
    kafkaAdmin = kafka.admin();
    await kafkaAdmin.connect();
    logger.info('✅ Kafka admin client connected');

    // Wait for Kafka to be fully ready
    await waitForKafkaHealth(kafkaAdmin);

    // Define required topics
    const requiredTopics = ['user-events', 'order-events', 'system-events'];

    // Check and create topics if they don't exist
    await checkAndCreateKafkaTopics(kafkaAdmin, requiredTopics);

    // Create producer
    kafkaProducer = kafka.producer({
      allowAutoTopicCreation: false, // We manage topics explicitly
      transactionTimeout: 30000,
      maxInFlightRequests: 5,
      idempotent: true,
      retry: {
        initialRetryTime: 300,
        retries: 5,
        factor: 0.2,
        multiplier: 2,
        maxRetryTime: 30000,
      }
    });

    await kafkaProducer.connect();
    logger.info('✅ Kafka producer connected');

    // Create consumer
    kafkaConsumer = kafka.consumer({
      groupId: process.env.KAFKA_GROUP_ID || 'app-group',
      sessionTimeout: 30000,
      heartbeatInterval: 3000,
      maxWaitTimeInMs: 5000,
      retry: {
        initialRetryTime: 300,
        retries: 5,
        factor: 0.2,
        multiplier: 2,
        maxRetryTime: 30000,
      }
    });

    await kafkaConsumer.connect();
    logger.info('✅ Kafka consumer connected');

    // Subscribe to topics with error handling
    for (const topic of requiredTopics) {
      try {
        await kafkaConsumer.subscribe({
          topic,
          fromBeginning: false
        });
        logger.info(`✅ Subscribed to Kafka topic: ${topic}`);
      } catch (error) {
        logger.error({ err: error }, `❌ Failed to subscribe to topic ${topic}`);
        throw error;
      }
    }

    // Set up event handlers
    kafkaProducer.on('producer.connect', () => {
      logger.info('🔄 Kafka producer reconnected');
    });

    kafkaProducer.on('producer.disconnect', () => {
      logger.warn('⚠️ Kafka producer disconnected');
    });

    kafkaConsumer.on('consumer.connect', () => {
      logger.info('🔄 Kafka consumer reconnected');
    });

    kafkaConsumer.on('consumer.disconnect', () => {
      logger.warn('⚠️ Kafka consumer disconnected');
    });

    kafkaConsumer.on('consumer.crash', ({ payload }) => {
      logger.error({ err: payload?.error, payload }, '💥 Kafka consumer crashed');
    });

    kafkaAdmin.on('admin.connect', () => {
      logger.info('🔄 Kafka admin reconnected');
    });

    kafkaAdmin.on('admin.disconnect', () => {
      logger.warn('⚠️ Kafka admin disconnected');
    });

  } catch (error) {
    logger.error({ err: error }, '❌ Kafka initialization failed');
    throw error;
  }
};

const publishToRabbit = async (exchange, routingKey, message, options = {}) => {
  try {
    if (!rabbitChannel) throw new Error('RabbitMQ channel is not available');
    const buffer = Buffer.from(JSON.stringify(message));
    const result = rabbitChannel.publish(exchange, routingKey, buffer, {
      persistent: true,
      timestamp: Date.now(),
      ...options // e.g. { headers: { 'x-delay': ms } }; caller options win over the defaults
    });
    logger.info({ exchange, routingKey }, '📤 Published message to RabbitMQ');
    return result;
  } catch (error) {
    logger.error({ err: error }, '❌ RabbitMQ publish error');
    throw error;
  }
};

// Subscribes on the current channel (also used to restore consumers after a reconnect)
const subscribeRabbitConsumer = async (queue, callback) => {
  if (!rabbitChannel) throw new Error('RabbitMQ channel is not available');
  const channel = rabbitChannel;
  await channel.consume(queue, async (msg) => {
    if (msg) {
      try {
        const content = JSON.parse(msg.content.toString());
        await callback(content);
        channel.ack(msg);
      } catch (error) {
        logger.error({ err: error }, '❌ RabbitMQ consume error');
        channel.nack(msg, false, false); // Send to DLQ
      }
    }
  });
};

const consumeFromRabbit = async (queue, callback) => {
  try {
    await subscribeRabbitConsumer(queue, callback);
    rabbitConsumers.push({ queue, callback });
  } catch (error) {
    logger.error({ err: error }, '❌ RabbitMQ consumer setup error');
    throw error;
  }
};

const publishToKafka = async (topic, message) => {
  try {
    if (!kafkaProducer) throw new Error('Kafka producer is not available');
    await kafkaProducer.send({
      topic,
      messages: [
        {
          key: message.id || null,
          value: JSON.stringify(message),
          timestamp: Date.now().toString()
        }
      ]
    });
    logger.info({ topic }, '📤 Published message to Kafka');
  } catch (error) {
    logger.error({ err: error }, '❌ Kafka publish error');
    throw error;
  }
};

const consumeFromKafka = async (callback) => {
  try {
    if (!kafkaConsumer) throw new Error('Kafka consumer is not available');
    await kafkaConsumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          const content = JSON.parse(message.value.toString());
          logger.info({ topic, partition }, '📨 Received Kafka message');
          await callback(topic, content);
        } catch (error) {
          logger.error({ err: error }, '❌ Kafka consume error');
        }
      }
    });
    logger.info('🎯 Kafka consumer is now running');
  } catch (error) {
    logger.error({ err: error }, '❌ Kafka consumer setup error');
    throw error;
  }
};

const healthCheck = async () => {
  const status = {
    rabbitmq: false,
    kafka: {
      admin: false,
      producer: false,
      consumer: false
    },
    timestamp: new Date().toISOString()
  };

  try {
    // Check RabbitMQ
    if (rabbitConnection && rabbitChannel && !rabbitConnection.connection?.stream?.destroyed) {
      status.rabbitmq = true;
    }

    // Check Kafka components
    if (kafkaAdmin) {
      try {
        await kafkaAdmin.listTopics();
        status.kafka.admin = true;
      } catch (e) {
        logger.warn({ err: e }, 'Kafka admin health check failed');
      }
    }

    // Note: KafkaJS doesn't provide direct health check for producer/consumer
    // We assume they're healthy if admin is healthy and connections exist
    if (kafkaProducer && status.kafka.admin) {
      status.kafka.producer = true;
    }

    if (kafkaConsumer && status.kafka.admin) {
      status.kafka.consumer = true;
    }

  } catch (error) {
    logger.error({ err: error }, 'Health check error');
  }

  return status;
};

const gracefulShutdown = async () => {
  logger.info('🛑 Initiating graceful shutdown...');
  shuttingDown = true;
  clearTimeout(rabbitReconnectTimer);
  rabbitReconnectTimer = null;

  // Each step is independent: one failing disconnect must not skip the others
  const steps = [
    ['Kafka consumer', () => kafkaConsumer?.disconnect()],
    ['Kafka producer', () => kafkaProducer?.disconnect()],
    ['Kafka admin', () => kafkaAdmin?.disconnect()],
    ['RabbitMQ channel', () => rabbitChannel?.close()],
    ['RabbitMQ connection', () => rabbitConnection?.close()],
  ];

  for (const [name, fn] of steps) {
    try {
      await fn();
      logger.info(`✅ ${name} closed`);
    } catch (error) {
      logger.error({ err: error }, `❌ Error closing ${name}`);
    }
  }

  rabbitChannel = null;
  rabbitConnection = null;
  kafkaConsumer = null;
  kafkaProducer = null;
  kafkaAdmin = null;
};

module.exports = {
  initializeQueues,
  publishToRabbit,
  consumeFromRabbit,
  publishToKafka,
  consumeFromKafka,
  healthCheck,
  gracefulShutdown,
  getRabbitChannel: () => rabbitChannel,
  getKafkaProducer: () => kafkaProducer,
  getKafkaConsumer: () => kafkaConsumer,
  getKafkaAdmin: () => kafkaAdmin
};