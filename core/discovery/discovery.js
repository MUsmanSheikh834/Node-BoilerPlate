// Convention-based module discovery: dropping a file in the right place is the whole wiring.
//   routes : src/edge/http/routes/<name>.routes.js   -> registered at /api/v1/<name>
//            optional `module.exports.meta = { tag, description, prefix }`
//   schemas: src/schemas/*.schema.js (top level only)  -> exports { schemaName: jsonSchema }
//   models : src/models/*.model.js -> module.exports = (sequelize) => Model
//            optional `fn.associate = (models) => {}` and `fn.dependsOn = ['Parent']` (sync-order hint)
const fs = require('fs');
const path = require('path');

// Domain folders (edge/http/routes, schemas, models) still live in src/ until their module is moved (phase 2a)
const SRC = path.join(__dirname, '..', '..', 'src');
const listFiles = (dir, suffix) =>
  (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [])
    .filter((e) => e.isFile() && e.name.endsWith(suffix))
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
const defineModels = (sequelize, dir) => {
  const definers = discoverModelDefiners(dir);
  const models = {};
  const hints = {};
  for (const { file, define } of definers) {
    if (typeof define !== 'function') throw new Error(`${file} must export (sequelize) => Model`);
    const model = define(sequelize);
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

module.exports = {
  discoverRoutes,
  buildSwaggerTags,
  discoverSchemas,
  discoverModelDefiners,
  defineModels,
  getSyncOrder
};
