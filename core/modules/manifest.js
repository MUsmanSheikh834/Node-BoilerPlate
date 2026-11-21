// Module manifest: normalise + validate modules/<name>/module.js and order the modules by dependsOn.
// Spec (types): types/contracts.d.ts `ModuleManifest`. Pure functions: no DI, no DB, no Fastify.
const fs = require('fs');
const path = require('path');

/** @typedef {import('../../types/contracts').ModuleManifest} ModuleManifest */

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// DI-name suffix -> load layer. Global order across src/ and modules: models, strategy, repository, service, mediator.
const LAYER_SUFFIXES = [['Strategy', 'strategy'], ['Repository', 'repository'], ['Service', 'service'], ['Mediator', 'mediator']];

class ModuleManifestError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ModuleManifestError';
  }
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Layer a DI name loads in; names without a known suffix load with the services. */
const layerOf = (diName) => (LAYER_SUFFIXES.find(([suffix]) => diName.endsWith(suffix)) || [null, 'service'])[1];

const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile();
const isDir = (p) => fs.existsSync(p) && fs.statSync(p).isDirectory();

/**
 * Turn a raw manifest into a normalised one with absolute paths; throws ModuleManifestError on any problem
 * a single manifest can have (shape, missing file).
 * @param {ModuleManifest} raw
 * @param {string} dir absolute module folder
 */
const normalizeManifest = (raw, dir) => {
  const folder = path.basename(dir);
  const fail = (msg) => { throw new ModuleManifestError(`modules/${folder}: ${msg}`); };
  const abs = (rel) => path.resolve(dir, rel);

  if (!raw || typeof raw !== 'object') fail('module.js must export a manifest object');
  const { name, dependsOn = [], provides = {}, routes, publicRoutes = [], migrations, models, subscribe, notificationTypes, transports } = raw;
  if (typeof name !== 'string' || !KEBAB.test(name)) fail(`name "${name}" must be kebab-case`);
  if (name !== folder) fail(`name "${name}" must equal its folder name "${folder}"`);
  if (!Array.isArray(dependsOn) || dependsOn.some((d) => typeof d !== 'string')) fail('dependsOn must be an array of module names');
  if (typeof provides !== 'object' || Array.isArray(provides) || provides === null) fail('provides must be an object { diName: file }');
  if (!Array.isArray(publicRoutes) || publicRoutes.some((r) => typeof r !== 'string' || !r.startsWith('/'))) {
    fail('publicRoutes must be an array of paths starting with "/"');
  }
  if (subscribe !== undefined && typeof subscribe !== 'function') fail('subscribe must be a function (events, container) => void');

  const normProvides = Object.entries(provides).map(([diName, spec]) => {
    const { file, factory } = typeof spec === 'string' ? { file: spec } : spec || {};
    if (typeof file !== 'string') fail(`provides.${diName} needs a file`);
    const absFile = abs(file);
    if (!isFile(absFile)) fail(`provides.${diName}: file ${file} does not exist`);
    return { diName, file: absFile, factory: factory || `create${cap(diName)}`, layer: layerOf(diName) };
  });

  let normRoutes = null;
  if (routes) {
    const file = routes.file || './routes.js';
    const prefix = routes.prefix || `/api/v1/${name}`;
    if (!isFile(abs(file))) fail(`routes.file ${file} does not exist`);
    if (!prefix.startsWith('/')) fail(`routes.prefix "${prefix}" must start with "/"`);
    normRoutes = {
      file: abs(file),
      prefix,
      tag: routes.meta?.tag || name,
      description: routes.meta?.description || `${name} operations`
    };
  }

  const dirOrNull = (key, rel) => {
    if (rel === undefined) return null;
    if (!isDir(abs(rel))) fail(`${key} folder ${rel} does not exist`);
    return abs(rel);
  };
  let normNotifications = null;
  if (notificationTypes !== undefined) {
    if (!isFile(abs(notificationTypes))) fail(`notificationTypes file ${notificationTypes} does not exist`);
    normNotifications = abs(notificationTypes);
  }
  // Optional transport handler files: { grpc, socket, mqtt } -> absolute path or null (core/transports load them)
  const normTransports = { grpc: null, socket: null, mqtt: null };
  if (transports !== undefined) {
    if (typeof transports !== 'object' || Array.isArray(transports) || transports === null) fail('transports must be an object { grpc?, socket?, mqtt? }');
    for (const [kind, file] of Object.entries(transports)) {
      if (!(kind in normTransports)) fail(`transports.${kind} is not a known transport (grpc, socket, mqtt)`);
      if (typeof file !== 'string') fail(`transports.${kind} must be a file path`);
      if (!isFile(abs(file))) fail(`transports.${kind} file ${file} does not exist`);
      normTransports[kind] = abs(file);
    }
  }
  // modules/<name>/schemas.js is a convention (optional); its schemas feed ajv/Fastify and the module's mediators
  const schemasFile = path.join(dir, 'schemas.js');

  return {
    name,
    dir,
    dependsOn,
    provides: normProvides,
    routes: normRoutes,
    publicRoutes,
    migrations: dirOrNull('migrations', migrations),
    models: dirOrNull('models', models),
    schemas: isFile(schemasFile) ? schemasFile : null,
    subscribe: subscribe || null,
    notificationTypes: normNotifications,
    transports: normTransports
  };
};

/**
 * Cross-manifest checks: duplicate module name, unknown dependsOn, dependency cycle, duplicate DI name
 * (between modules and against `reservedNames`, e.g. the names already provided from src/).
 */
const validateManifests = (manifests, reservedNames = []) => {
  const byName = new Map();
  for (const m of manifests) {
    if (byName.has(m.name)) throw new ModuleManifestError(`module "${m.name}" is registered twice`);
    byName.set(m.name, m);
  }
  for (const m of manifests) {
    for (const dep of m.dependsOn) {
      if (dep === m.name) throw new ModuleManifestError(`module "${m.name}" cannot depend on itself`);
      if (!byName.has(dep)) throw new ModuleManifestError(`module "${m.name}" dependsOn unknown module "${dep}" (not in modules/registry.js)`);
    }
  }
  sortModules(manifests); // throws on a cycle

  const owner = new Map([...reservedNames].map((n) => [n, 'src/ (legacy layer layout)']));
  for (const m of manifests) {
    for (const { diName } of m.provides) {
      if (owner.has(diName)) {
        throw new ModuleManifestError(`duplicate DI name "${diName}": module "${m.name}" and ${owner.get(diName)} both provide it`);
      }
      owner.set(diName, `module "${m.name}"`);
    }
  }
};

/** Topological order (dependencies first); ties keep registry order. Throws on a cycle with the cycle path. */
const sortModules = (manifests) => {
  const byName = new Map(manifests.map((m) => [m.name, m]));
  const done = new Set();
  const stack = [];
  const out = [];
  const visit = (m) => {
    if (done.has(m.name)) return;
    if (stack.includes(m.name)) {
      throw new ModuleManifestError(`module dependency cycle: ${[...stack.slice(stack.indexOf(m.name)), m.name].join(' -> ')}`);
    }
    stack.push(m.name);
    for (const dep of m.dependsOn) if (byName.has(dep)) visit(byName.get(dep));
    stack.pop();
    done.add(m.name);
    out.push(m);
  };
  manifests.forEach(visit);
  return out;
};

/**
 * Load, normalise, validate and order the registered modules.
 * @param {string[]} names enabled module names (modules/registry.js)
 * @param {{ modulesDir: string, reservedNames?: string[] }} options
 */
const resolveModules = (names, { modulesDir, reservedNames = [] }) => {
  if (!Array.isArray(names) || names.some((n) => typeof n !== 'string')) {
    throw new ModuleManifestError('modules/registry.js must export an array of module names');
  }
  const seen = new Set();
  const manifests = names.map((name) => {
    if (seen.has(name)) throw new ModuleManifestError(`module "${name}" is registered twice in modules/registry.js`);
    seen.add(name);
    const dir = path.join(modulesDir, name);
    const file = path.join(dir, 'module.js');
    if (!isFile(file)) throw new ModuleManifestError(`modules/${name}: module.js not found (registered in modules/registry.js)`);
    return normalizeManifest(require(file), dir);
  });
  validateManifests(manifests, reservedNames);
  return sortModules(manifests);
};

module.exports = { ModuleManifestError, KEBAB, layerOf, normalizeManifest, validateManifests, sortModules, resolveModules };
