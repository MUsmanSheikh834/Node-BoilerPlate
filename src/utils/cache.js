const { cache } = require('../config/cache.config');
const { logger } = require('./logger');

const cacheUtility = {
  // Generate cache key with prefix
  generateKey: (prefix, ...parts) => {
    return [prefix, ...parts].filter(Boolean).join(':');
  },

  // Cache wrapper for functions
  withCache: (keyGenerator, ttl = 3600) => {
    return (target, propertyKey, descriptor) => {
      const originalMethod = descriptor.value;

      descriptor.value = async function (...args) {
        const cacheKey = keyGenerator(...args);
        
        // Try to get from cache
        const cached = await cache.get(cacheKey);
        if (cached !== null) {
          logger.debug(`Cache hit: ${cacheKey}`);
          return cached;
        }

        // Execute original method
        const result = await originalMethod.apply(this, args);

        // Store in cache
        if (result !== null && result !== undefined) {
          await cache.set(cacheKey, result, ttl);
          logger.debug(`Cache set: ${cacheKey}`);
        }

        return result;
      };

      return descriptor;
    };
  },

  // Invalidate cache patterns
  invalidatePattern: async (pattern) => {
    try {
      await cache.deletePattern(pattern);
      logger.debug(`Cache pattern invalidated: ${pattern}`);
      return true;
    } catch (error) {
      logger.error('Cache invalidation error:', error);
      return false;
    }
  },

  // Cache tags management
  taggedCache: {
    async set(key, value, tags = [], ttl = 3600) {
      // Store the main value
      await cache.set(key, value, ttl);

      // Store tags
      for (const tag of tags) {
        const tagKey = `tag:${tag}`;
        const taggedKeys = await cache.get(tagKey) || [];
        
        if (!taggedKeys.includes(key)) {
          taggedKeys.push(key);
          await cache.set(tagKey, taggedKeys, 86400); // 24 hours
        }
      }
    },

    async invalidateTag(tag) {
      const tagKey = `tag:${tag}`;
      const taggedKeys = await cache.get(tagKey) || [];

      // Delete all keys with this tag
      for (const key of taggedKeys) {
        await cache.delete(key);
      }

      // Delete the tag itself
      await cache.delete(tagKey);

      logger.debug(`Invalidated ${taggedKeys.length} keys for tag: ${tag}`);
    }
  },

  // Distributed locking
  lock: {
    async acquire(resource, ttl = 5000) {
      const lockKey = `lock:${resource}`;
      const lockValue = Date.now() + ttl;

      const acquired = await cache.set(lockKey, lockValue, Math.ceil(ttl / 1000), 'NX');
      
      if (acquired) {
        logger.debug(`Lock acquired: ${resource}`);
        return lockValue;
      }

      return null;
    },

    async release(resource, lockValue) {
      const lockKey = `lock:${resource}`;
      const currentValue = await cache.get(lockKey);

      if (currentValue === lockValue) {
        await cache.delete(lockKey);
        logger.debug(`Lock released: ${resource}`);
        return true;
      }

      return false;
    },

    async extend(resource, lockValue, ttl = 5000) {
      const lockKey = `lock:${resource}`;
      const currentValue = await cache.get(lockKey);

      if (currentValue === lockValue) {
        const newValue = Date.now() + ttl;
        await cache.set(lockKey, newValue, Math.ceil(ttl / 1000));
        logger.debug(`Lock extended: ${resource}`);
        return newValue;
      }

      return null;
    }
  },

  // Rate limiting
  rateLimiter: {
    async checkLimit(identifier, limit = 100, window = 60) {
      const key = `rate:${identifier}`;
      const current = await cache.get(key) || 0;

      if (current >= limit) {
        return {
          allowed: false,
          remaining: 0,
          resetAt: Date.now() + (window * 1000)
        };
      }

      const newCount = current + 1;
      
      if (current === 0) {
        await cache.set(key, newCount, window);
      } else {
        await cache.set(key, newCount);
      }

      return {
        allowed: true,
        remaining: limit - newCount,
        resetAt: Date.now() + (window * 1000)
      };
    }
  },

  // Cache warming
  async warmCache(operations) {
    const results = [];
    
    for (const operation of operations) {
      try {
        const result = await operation();
        results.push({ success: true, operation: operation.name });
      } catch (error) {
        logger.error(`Cache warming failed for ${operation.name}:`, error);
        results.push({ success: false, operation: operation.name, error: error.message });
      }
    }

    return results;
  },

  // Cache statistics
  async getStats() {
    // This would connect to Redis INFO command
    // For now, return mock stats
    return {
      hits: 0,
      misses: 0,
      hitRate: 0,
      memoryUsage: '0MB',
      totalKeys: 0,
      evictedKeys: 0
    };
  }
};

module.exports = cacheUtility;