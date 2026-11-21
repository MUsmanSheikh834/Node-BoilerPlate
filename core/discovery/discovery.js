// Convention-based module discovery: dropping a file in the right place is the whole wiring.
//   routes : modules/<name>/routes.js (manifest prefix) or LEGACY src/edge/http/routes/<name>.routes.js -> /api/v1/<name>
//            optional `module.exports.meta = { tag, description, prefix }`
//   schemas: modules/<name>/schemas.js or src/schemas/*.schema.js (top level only; the only file left there is a shim)  -> exports { schemaName: jsonSchema }
//   models : modules/<name>/models/*.js or LEGACY src/models/*.model.js -> module.exports = (sequelize) => Model
//            optional `fn.associate = (models) => {}` and `fn.dependsOn = ['Parent']` (sync-order hint)
const fs = require('fs');
const path = require('path');
const { getModules } = require('../modules/modules');
const { isModuleShim } = require('../modules/shim');

// Domain folders (edge/http/routes, schemas, models) still live in src/ until their module is moved (phase 2a)
const SRC = path.join(__dirname, '..', '..', 'src');
const listFiles = (dir, suffix) =>
  (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [])
    .filter((e) => e.isFile() && e.name.endsWith(suffix) && !isModuleShim(path.join(dir, e.name))) // skip LEGACY shims of moved modules
    .map((e) => e.name)
    .sort();

/** @returns {Array<{name:string,file:string,plugin:any,prefix:string,tag:string,description:string}>} */
const discoverRoutes = (dir = path.join(SRC, 'edge', 'http', 'routes')) =>
  listFiles(dir, '.routes.js').map((file) => {
    const name = file.slice(0, -'.routes.js'.length);
    const plugin = require(path.join(dir, file));
    const meta = plugin.meta || {};
    return {
      name,
      file,
      plugin,
      prefix: meta.prefix || `/api/v1/${name}`,
      tag: meta.tag || name,
      description: meta.description || `${name} operations`
    };
  });

/** Swagger tags derived from discovered routes. */
const buildSwaggerTags = (routes = discoverRoutes()) =>
  routes.map(({ tag, description }) => ({ name: tag, description }));

/** Merge every top-level *.schema.js export into one { name: schema } map (duplicate names are an error). */
const discoverSchemas = (dir = path.join(SRC, 'schemas')) => {
  const all = {};
  for (const file of listFiles(dir, '.schema.js')) {
    for (const [key, value] of Object.entries(require(path.join(dir, file)))) {
      if (key in all) throw new Error(`Duplicate schema name '${key}' (second definition in ${file})`);
      all[key] = value;
    }
  }
  return all;
};

/** @returns {Array<{file:string,define:Function}>} model definers found in src/models */
const discoverModelDefiners = (dir = path.join(SRC, 'models')) =>
  listFiles(dir, '.model.js').map((file) => ({ file, define: require(path.join(dir, file)) }));

/**
 * Define every discovered model, then run each associate(models) hook once all exist.
 * @returns {Record<string, any>} models keyed by Sequelize model name
 */
const defineModels = (sequelize, dir, extraDefiners = []) => {
  const definers = [...discoverModelDefiners(dir), ...extraDefiners];
  const models = {};
  const hints = {};
  for (const { file, define } of definers) {
    if (typeof define !== 'function') throw new Error(`${file} must export (sequelize) => Model`);
    const model = define(sequelize);
    if (models[model.name]) throw new Error(`Duplicate model name '${model.name}' (second definition in ${file})`);
    models[model.name] = model;
    hints[model.name] = define.dependsOn || [];
  }
  for (const { define } of definers) if (typeof define.associate === 'function') define.associate(models);
  Object.defineProperty(models, '__dependsOn', { value: hints, enumerable: false });
  return models;
};

/**
 * Model names ordered parents-first: a model comes after the targets of its belongsTo associations
 * and after anything in its `dependsOn` hint. Cycles fall back to discovery order (no infinite loop).
 */
const getSyncOrder = (models) => {
  const names = Object.keys(models);
  const parentsOf = (name) => {
    const model = models[name];
    const fromAssoc = Object.values(model.associations || {})
      .filter((a) => a.associationType === 'BelongsTo')
      .map((a) => a.target && a.target.name);
    const hinted = (models.__dependsOn && models.__dependsOn[name]) || [];
    return [...new Set([...fromAssoc, ...hinted])].filter((p) => p !== name && models[p]);
  };
  const ordered = [];
  const state = {};
  const visit = (name) => {
    if (state[name]) return;
    state[name] = 1;
    parentsOf(name).forEach(visit);
    ordered.push(name);
  };
  names.forEach(visit);
  return ordered;
};

// ---- modules/<name>/ (manifest-driven; see core/modules/manifest.js). src/ discovery above is unchanged. ----

/** Routes of the registered modules, mounted at the manifest prefix (default /api/v1/<name>). */
const discoverModuleRoutes = (modules = getModules()) =>
  modules.filter((m) => m.routes).map((m) => ({
    name: m.name,
    file: path.basename(m.routes.file),
    plugin: require(m.routes.file),
    prefix: m.routes.prefix,
    tag: m.routes.tag,
    description: m.routes.description
  }));

/** src routes first, then module routes (module order = dependsOn order). */
const discoverAllRoutes = (modules = getModules()) => [...discoverRoutes(), ...discoverModuleRoutes(modules)];

/** Schemas of one module (modules/<n>/schemas.js) or {} when it has none. */
const loadModuleSchemas = (m) => (m.schemas ? require(m.schemas) : {});

/**
 * src schemas + every module's schemas.js in one { name: schema } map. A duplicate name or a duplicate $id
 * (across src/ and modules) is an error, so a clash fails boot instead of silently shadowing.
 */
const discoverAllSchemas = (modules = getModules()) => {
  const all = discoverSchemas();
  const ids = new Map(Object.entries(all).filter(([, s]) => s && s.$id).map(([_k, s]) => [s.$id, 'src/schemas']));
  for (const m of modules) {
    for (const [key, schema] of Object.entries(loadModuleSchemas(m))) {
      if (key in all) throw new Error(`Duplicate schema name '${key}' (module '${m.name}' redefines it)`);
      if (schema && schema.$id) {
        if (ids.has(schema.$id)) throw new Error(`Duplicate schema $id '${schema.$id}' (module '${m.name}' and ${ids.get(schema.$id)})`);
        ids.set(schema.$id, `module '${m.name}'`);
      }
      all[key] = schema;
    }
  }
  return all;
};

/** Model definers from modules/<n>/models/*.js (same convention as src/models: fn(sequelize), .associate, .dependsOn). */
const discoverModuleModelDefiners = (modules = getModules()) =>
  modules.filter((m) => m.models).flatMap((m) =>
    listFiles(m.models, '.js').map((file) => ({ file: `${m.name}/models/${file}`, define: require(path.join(m.models, file)) })));

module.exports = {
  discoverModuleRoutes,
  discoverAllRoutes,
  loadModuleSchemas,
  discoverAllSchemas,
  discoverModuleModelDefiners,
  discoverRoutes,
  buildSwaggerTags,
  discoverSchemas,
  discoverModelDefiners,
  defineModels,
  getSyncOrder
};
