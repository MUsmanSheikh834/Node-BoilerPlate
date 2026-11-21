const Redis = require('ioredis');
const { logger } = require('../logger/logger');

let redis = null;
let isClusterMode = false;

const waitForReady = (client, timeoutMs) => new Promise((resolve, reject) => {
  if (client.status === 'ready') return resolve();

  const cleanup = () => {
    clearTimeout(timer);
    client.off('ready', onReady);
  };
  const onReady = () => { cleanup(); resolve(); };
  const timer = setTimeout(() => {
    cleanup();
    reject(new Error(`Redis not ready after ${timeoutMs}ms (check REDIS_CLUSTER_NODES / Redis availability)`));
  }, timeoutMs);

  client.on('ready', onReady);
});

const initializeCache = async () => {
  try {
    const nodes = process.env.REDIS_CLUSTER_NODES?.split(',').map(n => n.trim()).filter(Boolean) || ['localhost:6379'];
    isClusterMode = nodes.length > 1;
    const connectTimeout = parseInt(process.env.REDIS_CONNECT_TIMEOUT, 10) || 10000;
    const label = isClusterMode ? 'cluster' : 'client';

    if (isClusterMode) {
      // Redis Cluster configuration
      redis = new Redis.Cluster(
        nodes.map(node => {
          const [host, port] = node.split(':');
          return { host, port: parseInt(port, 10) || 6379 };
        }),
        {
          redisOptions: {
            password: process.env.REDIS_PASSWORD || undefined,
            connectTimeout,
            maxRetriesPerRequest: 3,
          },
          clusterRetryStrategy: (times) => {
            const delay = Math.min(times * 50, 2000);
            return delay;
          },
          enableOfflineQueue: true,
        }
      );
    } else {
      // Single Redis client configuration
      const [host, port] = nodes[0].split(':');
      redis = new Redis({
        host,
        port: parseInt(port, 10) || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        connectTimeout,
        retryStrategy: (times) => {
          const delay = Math.min(times * 50, 2000);
          return delay;
        },
        enableOfflineQueue: true,
      });
    }

    // Handle connection events
    // Handle connection events (attached before waiting so no event is missed)
    redis.on('error', (err) => {
      logger.error({ err }, `Redis ${label} error`);
    });

    redis.on('ready', () => {
      logger.info(`Redis ${label} ready`);
    });

    redis.on('close', () => {
      logger.warn(`Redis ${label} connection closed`);
    });

    // Fail fast instead of hanging forever when Redis is down
    await waitForReady(redis, connectTimeout);
    logger.info(`✅ Redis ${label} connected`);
  } catch (error) {
    logger.error({ err: error }, '❌ Cache initialization failed');
    if (redis) {
      redis.disconnect();
      redis = null;
    }
    throw error;
  }
};

const getRedis = () => redis;

const cache = {
  async get(key) {
    try {
      const value = await redis.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error({ err: error }, `Cache get error for key ${key}`);
      return null;
    }
  },

  async set(key, value, ttl = 3600) {
    try {
      const serialized = JSON.stringify(value);
      if (ttl) {
        await redis.set(key, serialized, 'EX', ttl);
      } else {
        await redis.set(key, serialized);
      }
      return true;
    } catch (error) {
      logger.error({ err: error }, `Cache set error for key ${key}`);
      return false;
    }
  },

  async delete(key) {
    try {
      await redis.del(key);
      return true;
    } catch (error) {
      logger.error({ err: error }, `Cache delete error for key ${key}`);
      return false;
    }
  },

  async deletePattern(pattern) {
    try {
      if (isClusterMode) {
        // In cluster mode, use keys command (ioredis handles cluster key distribution)
        const keys = [];
        const nodes = redis.nodes('master');
        for (const node of nodes) {
          const nodeKeys = await node.keys(pattern);
          keys.push(...nodeKeys);
        }
        if (keys.length > 0) {
          await redis.del(keys);
        }
      } else {
        // In single instance, use SCAN to avoid blocking
        let cursor = '0';
        do {
          const reply = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
          cursor = reply[0];
          const foundKeys = reply[1];
          if (foundKeys.length > 0) {
            await redis.del(foundKeys);
          }
        } while (cursor !== '0');
      }
      return true;
    } catch (error) {
      logger.error({ err: error }, `Cache delete pattern error for ${pattern}`);
      return false;
    }
  },

  async flush() {
    try {
      await redis.flushall();
      return true;
    } catch (error) {
      logger.error({ err: error }, 'Cache flush error');
      return false;
    }
  },
};

module.exports = {
  initializeCache,
  getRedis,
  cache,
};