const fs = require('fs').promises;
const path = require('path');
const { logger } = require('../logger/logger');
const { getModules } = require('../modules/modules');
const { loadModuleSchemas } = require('../discovery/discovery');
const { isModuleShim } = require('../modules/shim');

// Phase 2a: the kernel lives in core/; domain folders (models, repositories, services, mediators, strategies,
// schemas and the module-owned config files) still live in src/ until their module is moved.
const CORE_DIR = path.join(__dirname, '..');
const SRC_DIR = path.join(__dirname, '..', '..', 'src');
// Kernel files registered as 'utils' (name -> file); the DI names are unchanged from the old src/utils scan
const UTILITY_FILES = {
  ajv: 'validation/ajv.js',
  constants: 'constants/constants.js',
  discovery: 'discovery/discovery.js',
  errors: 'errors/errors.js',
  fastJson: 'validation/fast-json.js',
  logger: 'logger/logger.js',
  validator: 'validation/validator.js'
};

/**
 * Load all dependencies in the correct order
 * @param {object} container - DI Container instance
 * @param {string} baseDir - Base directory for module loading
 * @returns {object} Container with all dependencies loaded
 */
const loadAllDependencies = async (container, masterDb, replicaDb, baseDir = __dirname) => {
  try {
    logger.info('🚀 Starting dependency loading...');

    // Validate the registered modules first (unknown dependsOn, cycle, duplicate DI name, missing file fail here)
    getModules();

    // Load in dependency order
    await loadConfigurations(container, baseDir);
    await loadUtilities(container, baseDir);
    await loadModels(container, masterDb);
    await loadModels(container, replicaDb, {skipCache : true}, 'readModels');
    await loadValidatorsAndSerializers(container, baseDir);
    await loadStrategies(container, baseDir);
    await loadRepositories(container, baseDir);
    await loadServices(container, baseDir);
    await loadMediators(container, baseDir);
    // Everything is loaded: modules may now wire event subscriptions
    subscribeModules(container);

    logger.info(`✅ All dependencies loaded successfully (${container.size()} total)`);
    return container;

  } catch (error) {
    logger.error({ err: error }, '❌ Failed to load dependencies');
    throw error;
  }
};

/**
 * Load configuration modules
 */
const loadConfigurations = async (container, baseDir) => {
  logger.info('📁 Loading configurations...');
  // module-owned configs (audit, notifications: LEGACY shims in src/config pointing at modules/) + kernel configs in core/config
  // (src/config also holds shims for the moved kernel configs; they resolve to the same module objects)
  const configs = {
    ...await loadModulesFromDirectory('config', baseDir, SRC_DIR),
    ...await loadModulesFromDirectory('config', baseDir, CORE_DIR)
  };
  container.registerBatch(configs);
  // 'cache' resolves to the cache client ({ get, set, delete, ... }) that services expect;
  // the whole cache.config module stays available as 'cacheConfig'.
  if (configs.cache) {
    container.register('cacheConfig', configs.cache);
    if (configs.cache.cache) container.register('cache', configs.cache.cache);
  }
  logger.info(`✅ Loaded ${Object.keys(configs).length} configurations`);
};

/**
 * Load utility modules
 */
const loadUtilities = async (container, _baseDir) => {
  logger.info('🔧 Loading utilities...');
  // LEGACY: const utils = await loadModulesFromDirectory('utils', baseDir); (src/utils/*.js, now moved to core/)
  const utils = {};
  for (const [name, file] of Object.entries(UTILITY_FILES)) utils[name] = require(path.join(CORE_DIR, file));
  // Register utils as factories returning the value, so function utils (e.g. fastJson) are not invoked with the container
  // Each reserved name resolves to exactly one thing:
  //  - 'validator' is the ajv validators map (registered by loadValidatorsAndSerializers, used by socket.io);
  //    the utils/validator module (createValidator factory) is exposed as 'validatorUtils'.
  //  - 'logger' is the pino logger instance; the utils/logger module (helpers) is 'loggerUtils'.
  const RESERVED = { validator: 'validatorUtils', logger: 'loggerUtils' };
  Object.entries(utils).forEach(([name, util]) =>
    container.register(RESERVED[name] || name, () => util, { singleton: true }));
  // in-process event bus ('events'); modules subscribe in their manifest's subscribe(events, container)
  container.register('events', () => require('../events/events').events, { singleton: true });
  if (utils.logger?.logger) container.register('logger', () => utils.logger.logger, { singleton: true });
  logger.info(`✅ Loaded ${Object.keys(utils).length} utilities`);
};

/**
 * Load and initialize models
 */
const loadModels = async (container, masterDb, options = {}, name = 'models') => {
  logger.info('🗃️ Loading models...');
  try {
    const { initializeModels } = require('../db/models');
    const models = initializeModels(masterDb, options);
    const { waitForModelSync } = require('../db/models');
    if (typeof waitForModelSync === 'function') await waitForModelSync();
    container.register(name, models, { singleton: true });
    logger.info(`✅ Loaded and initialized models`);
  } catch (error) {
    logger.error({ err: error }, '❌ Failed to load models');
    throw error;
  }
};

// load ajv schemas
const loadValidatorsAndSerializers = async(container, _baseDir) => {
  logger.info('🗃️ Loading ajv schemas...');
  try {
    const {initializeValidatorsAndSerializers} = require('../validation/schemas');
    const ajv = container.resolve('ajv');
    const fastJson = require('fast-json-stringify')
    // laod all schemas
    const {validators,serializers} = initializeValidatorsAndSerializers(ajv, fastJson);

    // container.register('schema', schemas);
    container.register('validator', validators, {singleton: true});
    container.register('serializer', serializers, {singleton: true});

  } catch (error) {
    logger.error({ err: error }, '❌ Failed to load ajv schemas');
    throw error;
  }

}

/**
 * Load strategy modules
 */
const loadStrategies = async (container, baseDir) => {
  logger.info('🎯 Loading strategies...');
  const strategies = await loadFactoryModules('strategies', 'Strategy', container, baseDir);
  // then the registered modules' strategys (global layer order is kept across both layouts)
  Object.assign(strategies, loadModuleLayer(container, 'strategy'));
  logger.info(`✅ Loaded ${Object.keys(strategies).length} strategies`);
};

/**
 * Load repository modules
 */
const loadRepositories = async (container, baseDir) => {
  logger.info('🏪 Loading repositories...');
  const repositories = await loadFactoryModules('repositories', 'Repository', container, baseDir);
  // then the registered modules' repositorys (global layer order is kept across both layouts)
  Object.assign(repositories, loadModuleLayer(container, 'repository'));
  logger.info(`✅ Loaded ${Object.keys(repositories).length} repositories`);
};

/**
 * Load service modules
 */
const loadServices = async (container, baseDir) => {
  logger.info('⚙️ Loading services...');
  const services = await loadFactoryModules('services', 'Service', container, baseDir);
  // then the registered modules' services (global layer order is kept across both layouts)
  Object.assign(services, loadModuleLayer(container, 'service'));
  logger.info(`✅ Loaded ${Object.keys(services).length} services`);
};

/**
 * Load mediator modules with validation
 */
const loadMediators = async (container, baseDir) => {
  logger.info('🔄 Loading mediators...');
  const mediators = await loadMediatorsWithValidation(container, baseDir);
  Object.assign(mediators, loadModuleLayer(container, 'mediator'));
  logger.info(`✅ Loaded ${Object.keys(mediators).length} mediators`);
};

/**
 * Register one layer (strategy | repository | service | mediator) of every registered module, in dependsOn order.
 * A module mediator gets its validator from the module's own schemas.js. A DI name already taken fails boot.
 */
const loadModuleLayer = (container, layer) => {
  const loaded = {};
  for (const m of getModules()) {
    for (const { diName, file, factory, layer: provideLayer } of m.provides) {
      if (provideLayer !== layer) continue;
      if (container.has(diName)) throw new Error(`Module '${m.name}' cannot register '${diName}': DI name already taken`);
      const createFunction = require(file)[factory];
      if (typeof createFunction !== 'function') {
        throw new Error(`Module '${m.name}': ${path.relative(m.dir, file)} does not export ${factory}()`);
      }
      const deps = container.resolveAll();
      let instance;
      if (layer === 'mediator') {
        const { createValidator } = require('../validation/validator');
        const validator = createValidator(loadModuleSchemas(m));
        instance = createFunction({ ...deps, validator });
        container.register(diName.replace(/Mediator$/, 'Validator'), validator);
      } else {
        instance = createFunction(deps);
      }
      loaded[diName] = instance;
      container.register(diName, instance);
      logger.debug(`✓ Loaded ${layer} ${diName} (module ${m.name})`);
    }
  }
  return loaded;
};

/** Call every module's subscribe(events, container), in dependsOn order, once everything is loaded. */
const subscribeModules = (container) => {
  const events = container.resolve('events');
  for (const m of getModules()) {
    if (m.subscribe) m.subscribe(events, container);
  }
};

/**
 * Load modules from a directory
 */
const loadModulesFromDirectory = async (directory, baseDir, rootDir = SRC_DIR) => {
  const dirPath = path.join(rootDir, directory);
  const modules = {};

  try {
    const files = await fs.readdir(dirPath);

    for (const file of files) {
      if (shouldLoadFile(file)) {
        const moduleName = getModuleName(file);
        const modulePath = path.join(dirPath, file);
        
        try {
          const module = require(modulePath);
          modules[moduleName] = module;
          logger.debug(`✓ Loaded ${directory}/${moduleName}`);
        } catch (error) {
          logger.error({ err: error }, `❌ Failed to load ${directory}/${moduleName}`);
          throw error;
        }
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    logger.warn(`Directory not found or inaccessible: ${dirPath}`);
  }

  return modules;
};

/**
 * Load factory-based modules (repositories, services, strategies)
 */
const loadFactoryModules = async (directory, suffix, container, _baseDir) => {
  const dirPath = path.join(SRC_DIR, directory);
  const modules = {};

  try {
    const files = await fs.readdir(dirPath);

    for (const file of files) {
      const singularDirName = dirPath.endsWith('ies') ? `${directory.slice(0, -3)}y` : directory.slice(0, -1);
      
      if (file.endsWith(`.${singularDirName}.js`)) { // Remove 's' from directory name
        const name = file.replace(`.${singularDirName}.js`, '');
        if (name === 'base') continue; // base.*.js is a shared helper, not an injectable module
        if (isModuleShim(path.join(dirPath, file))) continue; // LEGACY shim of a moved module: its module registers it
        const modulePath = path.join(dirPath, file);

        try {
          const module = require(modulePath);
          const createFunction = module[`create${capitalize(name)}${suffix}`];
          
          if (createFunction && typeof createFunction === 'function') {
            const instance = createFunction(container.resolveAll());
            const instanceName = `${name}${suffix}`;
            
            modules[instanceName] = instance;
            container.register(instanceName, instance);
            
            logger.debug(`✓ Loaded ${singularDirName}: ${name}`);
          } else {
            logger.warn(`❌ No create function found for ${singularDirName}: ${name}`);
          }
        } catch (error) {
          logger.error({ err: error }, `❌ Failed to load ${singularDirName} ${name}`);
          throw error;
        }
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    logger.warn(`Directory not found or inaccessible: ${dirPath}`);
  }

  return modules;
};

/**
 * Load mediators with validation schemas
 */
const loadMediatorsWithValidation = async (container, baseDir) => {
  const mediatorPath = path.join(SRC_DIR, 'mediators');  
  const mediators = {};

  try {
    const files = await fs.readdir(mediatorPath);

    for (const file of files) {
      if (file.endsWith('.mediator.js')) {
        const name = file.replace('.mediator.js', '');
        const modulePath = path.join(mediatorPath, file);
        if (isModuleShim(modulePath)) continue; // LEGACY shim of a moved module: its module registers it
        
        try {
          const module = require(modulePath);
          const createFunction = module[`create${capitalize(name)}Mediator`];
          
          if (createFunction && typeof createFunction === 'function') {
            // Load schemas for validation
            const schemas = await loadSchema(name, baseDir);
            const { createValidator } = require('../validation/validator');
            const validator = createValidator(schemas);
            
            const mediator = createFunction({
              ...container.resolveAll(),
              validator
            });
            
            const validatorName = `${name}Validator`;
            const instanceName = `${name}Mediator`;
            mediators[instanceName] = mediator;
            
            container.register(instanceName, mediator);
            container.register(validatorName, validator);
            
            logger.debug(`✓ Loaded mediator: ${name}`);
          } else {
            logger.warn(`❌ No create function found for mediator: ${name}`);
          }
        } catch (error) {
          logger.error({ err: error }, `❌ Failed to load mediator ${name}`);
          throw error;
        }
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    logger.warn(`Directory not found or inaccessible: ${mediatorPath}`);
  }
  
  return mediators;
};

/**
 * Load schema for validation
 */
// Mediators without their own schema file reuse another one (auth bodies live in user.schema.js)
const SCHEMA_ALIASES = { auth: 'user' };

const loadSchema = async (name, _baseDir) => {
  try {
    const schemaPath = path.join(SRC_DIR, 'schemas', `${SCHEMA_ALIASES[name] || name}.schema.js`);
    return require(schemaPath);
  } catch (_error) {
    logger.debug(`No schema found for ${name}`);
    return {};
  }
};

/**
 * Check if file should be loaded
 */
const shouldLoadFile = (file) => {
  return file.endsWith('.js') && 
         !file.includes('.test.') && 
         !file.includes('.spec.') &&
         !file.startsWith('.');
};

/**
 * Extract module name from filename
 */
const getModuleName = (file) => {
  return file
    .replace('.js', '')
    .replace('.config', '')
    .replace(/\.(service|repository|strategy|mediator)$/, '');
};

/**
 * Capitalize first letter
 */
const capitalize = (str) => {
  return str.charAt(0).toUpperCase() + str.slice(1);
};

/**
 * Get loader statistics
 */
const getLoaderStats = (container, baseDir) => {
  return {
    ...container.getStats(),
    baseDirectory: baseDir
  };
};

/**
 * Load dependencies with custom configuration
 */
const loadDependenciesWithConfig = async (container, options = {}) => {
  const {
    baseDir = __dirname,
    skipModules = [],
    loadOrder = [
      'configurations',
      'utilities', 
      'models',
      'strategies',
      'repositories',
      'services',
      'mediators'
    ]
  } = options;

  logger.info('🔧 Loading dependencies with custom configuration...');

  const loaderMap = {
    configurations: () => loadConfigurations(container, baseDir),
    utilities: () => loadUtilities(container, baseDir),
    models: () => loadModels(container, options.masterDb),
    strategies: () => loadStrategies(container, baseDir),
    repositories: () => loadRepositories(container, baseDir),
    services: () => loadServices(container, baseDir),
    mediators: () => loadMediators(container, baseDir)
  };

  for (const moduleName of loadOrder) {
    if (!skipModules.includes(moduleName) && loaderMap[moduleName]) {
      await loaderMap[moduleName]();
    } else if (skipModules.includes(moduleName)) {
      logger.info(`⏭️ Skipping ${moduleName} (configured to skip)`);
    }
  }

  return container;
};

/**
 * Load specific module type
 */
const loadSpecificModule = async (container, moduleType, baseDir = __dirname, masterDb) => {
  const loaderMap = {
    config: () => loadConfigurations(container, baseDir),
    utils: () => loadUtilities(container, baseDir),
    models: () => loadModels(container, masterDb),
    strategies: () => loadStrategies(container, baseDir),
    repositories: () => loadRepositories(container, baseDir),
    services: () => loadServices(container, baseDir),
    mediators: () => loadMediators(container, baseDir)
  };

  if (!loaderMap[moduleType]) {
    throw new Error(`Unknown module type: ${moduleType}. Available: ${Object.keys(loaderMap).join(', ')}`);
  }

  return await loaderMap[moduleType]();
};

module.exports = { 
  loadAllDependencies,
  loadConfigurations,
  loadUtilities,
  loadModels,
  loadStrategies,
  loadRepositories,
  loadServices,
  loadMediators,
  loadModuleLayer,
  subscribeModules,
  loadModulesFromDirectory,
  loadFactoryModules,
  loadMediatorsWithValidation,
  loadSchema,
  loadDependenciesWithConfig,
  loadSpecificModule,
  getLoaderStats,
  shouldLoadFile,
  getModuleName,
  capitalize
};

// const fs = require('fs').promises;
// const path = require('path');
// const { logger } = require('../logger/logger');
// const { createContainer } = require('./container');

// const loadDependencies = async () => {
//   const container = createContainer();
  
//   try {
//     logger.info('Loading dependencies...');

//     // Load configurations
//     const configs = await loadModules('config', container);
    
//     // Load utilities
//     const utils = await loadModules('utils', container);
    
//     // Load strategies
//     const strategies = await loadStrategies(container);
    
//     // Load models
//     const models = require('../db/models');
//     container.register('models', models);
    
//     // Load repositories
//     const repositories = await loadRepositories(container);
    
//     // Load services
//     const services = await loadServices(container);
    
//     // Load mediators
//     const mediators = await loadMediators(container);

//     logger.info('✅ All dependencies loaded successfully');
    
//     return container;

//   } catch (error) {
//     logger.error('Failed to load dependencies:', error);
//     throw error;
//   }
// };

// const loadModules = async (directory, container) => {
//   const dirPath = path.join(__dirname, '..', directory);
//   const files = await fs.readdir(dirPath);
//   const modules = {};

//   for (const file of files) {
//     if (file.endsWith('.js') && !file.includes('.test.')) {
//       const moduleName = file.replace('.js', '').replace('.config', '');
//       const modulePath = path.join(dirPath, file);
      
//       try {
//         const module = require(modulePath);
//         modules[moduleName] = module;
        
//         logger.debug(`Loaded ${directory}/${moduleName}`);
//       } catch (error) {
//         logger.error(`Failed to load ${directory}/${moduleName}:`, error);
//       }
//     }
//   }

//   return modules;
// };

// const loadRepositories = async (container) => {
//   const repositories = {};
//   const repoPath = path.join(__dirname, '..', 'repositories');
//   const files = await fs.readdir(repoPath);

//   for (const file of files) {
//     if (file.endsWith('.repository.js')) {
//       const name = file.replace('.repository.js', '');
//       const modulePath = path.join(repoPath, file);
      
//       try {
//         const module = require(modulePath);
//         const createFunction = module[`create${capitalize(name)}Repository`];
        
//         if (createFunction) {
//           const repository = createFunction(container.resolve());
//           repositories[`${name}Repository`] = repository;
//           container.register(`${name}Repository`, repository);
          
//           logger.debug(`Loaded repository: ${name}`);
//         }
//       } catch (error) {
//         logger.error(`Failed to load repository ${name}:`, error);
//       }
//     }
//   }

//   return repositories;
// };

// const loadServices = async (container) => {
//   const services = {};
//   const servicePath = path.join(__dirname, '..', 'services');
//   const files = await fs.readdir(servicePath);

//   for (const file of files) {
//     if (file.endsWith('.service.js')) {
//       const name = file.replace('.service.js', '');
//       const modulePath = path.join(servicePath, file);
      
//       try {
//         const module = require(modulePath);
//         const createFunction = module[`create${capitalize(name)}Service`];
        
//         if (createFunction) {
//           const service = createFunction(container.resolve());
//           services[`${name}Service`] = service;
//           container.register(`${name}Service`, service);
          
//           logger.debug(`Loaded service: ${name}`);
//         }
//       } catch (error) {
//         logger.error(`Failed to load service ${name}:`, error);
//       }
//     }
//   }

//   return services;
// };

// const loadMediators = async (container) => {
//   const mediators = {};
//   const mediatorPath = path.join(__dirname, '..', 'mediators');
//   const files = await fs.readdir(mediatorPath);

//   for (const file of files) {
//     if (file.endsWith('.mediator.js')) {
//       const name = file.replace('.mediator.js', '');
//       const modulePath = path.join(mediatorPath, file);
      
//       try {
//         const module = require(modulePath);
//         const createFunction = module[`create${capitalize(name)}Mediator`];
        
//         if (createFunction) {
//           // Load schemas for validation
//           const schemas = await loadSchema(name);
//           const { createValidator } = require('../validation/validator');
//           const validator = createValidator(schemas);
          
//           const mediator = createFunction({
//             ...container.resolve(),
//             validator
//           });
          
//           mediators[`${name}Mediator`] = mediator;
//           container.register(`${name}Mediator`, mediator);
          
//           logger.debug(`Loaded mediator: ${name}`);
//         }
//       } catch (error) {
//         logger.error(`Failed to load mediator ${name}:`, error);
//       }
//     }
//   }

//   return mediators;
// };

// const loadStrategies = async (container) => {
//   const strategies = {};
//   const strategyPath = path.join(__dirname, '..', 'strategies');
//   const files = await fs.readdir(strategyPath);

//   for (const file of files) {
//     if (file.endsWith('.strategy.js')) {
//       const name = file.replace('.strategy.js', '');
//       const modulePath = path.join(strategyPath, file);
      
//       try {
//         const module = require(modulePath);
//         const createFunction = module[`create${capitalize(name)}Strategy`];
        
//         if (createFunction) {
//           const strategy = createFunction(container.resolve());
//           strategies[`${name}Strategy`] = strategy;
//           container.register(`${name}Strategy`, strategy);
          
//           logger.debug(`Loaded strategy: ${name}`);
//         }
//       } catch (error) {
//         logger.error(`Failed to load strategy ${name}:`, error);
//       }
//     }
//   }

//   return strategies;
// };

// const loadSchema = async (name) => {
//   try {
//     const schemaPath = path.join(__dirname, '..', 'schemas', `${name}.schema.js`);
//     return require(schemaPath);
//   } catch (error) {
//     logger.warn(`No schema found for ${name}`);
//     return {};
//   }
// };

// const capitalize = (str) => {
//   return str.charAt(0).toUpperCase() + str.slice(1);
// };

// module.exports = { loadDependencies };