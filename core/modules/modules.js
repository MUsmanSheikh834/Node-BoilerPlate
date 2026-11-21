// Enabled modules for this process: reads the composition root (<root>/modules/registry.js) BY PATH at runtime,
// so core/ never statically imports modules/ (boundary rule). Result is resolved once and cached.
const fs = require('fs');
const path = require('path');
const { resolveModules } = require('./manifest');
const { isModuleShim } = require('./shim');

const ROOT = path.join(__dirname, '..', '..');
const SRC_DIR = path.join(ROOT, 'src');
const CORE_DIR = path.join(ROOT, 'core');
const DEFAULT_MODULES_DIR = path.join(ROOT, 'modules');

// Fixed DI names registered by the loader itself
const BUILTIN_NAMES = [
  'models', 'readModels', 'validator', 'serializer', 'events', 'cacheConfig', 'cache',
  'ajv', 'constants', 'discovery', 'errors', 'fastJson', 'logger', 'validatorUtils', 'loggerUtils'
];
const SRC_LAYERS = [['strategies', 'strategy', 'Strategy'], ['repositories', 'repository', 'Repository'],
  ['services', 'service', 'Service'], ['mediators', 'mediator', 'Mediator']];

const listJs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js')) : []);

/** DI names the existing src/ layer layout (plus the loader) registers; modules may not reuse them. */
const getExistingDiNames = () => {
  const names = new Set(BUILTIN_NAMES);
  for (const [dirName, singular, suffix] of SRC_LAYERS) {
    for (const file of listJs(path.join(SRC_DIR, dirName))) {
      if (!file.endsWith(`.${singular}.js`)) continue;
      if (isModuleShim(path.join(SRC_DIR, dirName, file))) continue; // LEGACY shim of a moved module
      const name = file.slice(0, -`.${singular}.js`.length);
      if (name === 'base') continue;
      names.add(`${name}${suffix}`);
      if (suffix === 'Mediator') names.add(`${name}Validator`);
    }
  }
  for (const dir of [path.join(SRC_DIR, 'config'), path.join(CORE_DIR, 'config')]) {
    for (const file of listJs(dir)) names.add(file.replace('.js', '').replace('.config', ''));
  }
  return [...names];
};

let modulesDir = DEFAULT_MODULES_DIR;
let cache = null;

/** Ordered (dependsOn-sorted) normalised manifests of the registered modules. */
const getModules = () => {
  if (!cache) {
    const registryFile = path.join(modulesDir, 'registry.js');
    const names = fs.existsSync(registryFile) ? require(registryFile) : [];
    cache = resolveModules(names, { modulesDir, reservedNames: getExistingDiNames() });
  }
  return cache;
};

/**
 * Transport handler factories contributed by the enabled modules (manifest `transports.<kind>`), in module order.
 * The files are loaded by path at runtime (like the registry), so core/ never requires modules/ literally.
 * @param {'grpc'|'socket'|'mqtt'} kind
 * @returns {{ module: string, factory: Function }[]}
 */
const getTransportHandlers = (kind) =>
  getModules().filter((m) => m.transports && m.transports[kind]).map((m) => {
    const factory = require(m.transports[kind]);
    if (typeof factory !== 'function') throw new Error(`modules/${m.name}: transports.${kind} must export a factory function`);
    return { module: m.name, factory };
  });

/** Forget the cached result; optionally point at another modules folder (tests). */
const resetModules = (dir = DEFAULT_MODULES_DIR) => {
  modulesDir = dir;
  cache = null;
};

module.exports = { getModules, getTransportHandlers, resetModules, getExistingDiNames };
