const { logger } = require('../utils/logger');

const createContainer = () => {
  const dependencies = new Map();
  const singletons = new Map();

  return {

    register(name, factory, options = {}) {
      if (!name || typeof name !== 'string') {
        throw new Error('Dependency name must be a non-empty string');
      }

      dependencies.set(name, {
        factory,
        options: {
          singleton: false,
          ...options
        }
      });
      
      logger.debug(`✓ Registered dependency: ${name}${options.singleton ? ' (singleton)' : ''}`);
    },

    registerBatch(deps, options = {}) {
      Object.entries(deps).forEach(([name, factory]) => {
        this.register(name, factory, options);
      });
    },


    resolve(name) {
      if (!name) {
        return this.resolveAll();
      }

      if (!dependencies.has(name)) {
        throw new Error(`Dependency '${name}' not found. Available: ${this.list().join(', ')}`);
      }

      const { factory, options } = dependencies.get(name);

      // Handle singletons
      if (options.singleton) {
        if (!singletons.has(name)) {
          const instance = this.createInstance(factory, name);
          singletons.set(name, instance);
          logger.debug(`✓ Created singleton instance: ${name}`);
        }
        return singletons.get(name);
      }


      return this.createInstance(factory, name);
    },


    resolveAll() {
      const resolved = {};
      for (const [key] of dependencies) {
        try {
          resolved[key] = this.resolve(key);
        } catch (error) {
          logger.warn(`Failed to resolve dependency '${key}': ${error.message}`);
        }
      }
      return resolved;
    },

    createInstance(factory, name) {
      try {
        if (typeof factory === 'function') {
          // Pass container to factory for dependency injection
          return factory(this);
        }
        return factory;
      } catch (error) {
        logger.error(`Failed to create instance for '${name}': ${error.message}`);
        throw error;
      }
    },


    has(name) {
      return dependencies.has(name);
    },

    list() {
      return Array.from(dependencies.keys());
    },


    size() {
      return dependencies.size;
    },


    remove(name) {
      dependencies.delete(name);
      singletons.delete(name);
      logger.debug(`✓ Removed dependency: ${name}`);
    },

    clear() {
      const count = dependencies.size;
      dependencies.clear();
      singletons.clear();
      logger.debug(`✓ Cleared ${count} dependencies`);
    },

    getStats() {
      return {
        totalDependencies: dependencies.size,
        singletonInstances: singletons.size,
        dependencies: this.list()
      };
    }
  };
};

module.exports = { createContainer };
