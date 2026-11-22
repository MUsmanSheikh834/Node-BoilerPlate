#!/usr/bin/env node
// gen-module.js: scaffolds a module in the modular layout (modules/<kebab-name>/), mirroring next-boiler-plate.
//   npm run gen:module <plural-kebab-name>   e.g. invoices, product-categories (a singular name also works)
// Writes modules/<name>/ (index, module manifest, routes, controller, mediator, service, repository, schemas,
// models/, migrations/, README) plus __tests__/unit/<name>/mediator.test.js, then inserts the name in
// modules/registry.js (aborting, before writing anything, if the registry has an unexpected shape).
// The old scripts/generate-module.js (src/ layer layout) stays as the LEGACY `generate:module`.
const fs = require('fs');
const path = require('path');
const { buildNames } = require('./generate-module');

const ROOT = path.resolve(__dirname, '..');
const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// Exact registry shape the patcher understands (see modules/registry.js): one quoted name per line
const REGISTRY_SHAPE = /^(const modules = \[\n)((?: {2}'[a-z][a-z0-9-]*',\n)*)(\];)/m;

const TEMPLATES = {
  'modules/__name__/index.js': `/**
 * PUBLIC facade of the __name__ module: the only file other modules may require
 * (boundary rule: modules/<other>/index.js, never modules/<other>/service.js etc.).
 * Export only what other modules genuinely need; prefer events (core/events/events.js) over direct calls.
 */
module.exports = { name: '__name__' };
`,

  'modules/__name__/module.js': `// Manifest: read at boot by core/modules/manifest.js (spec: types/contracts.d.ts, ModuleManifest).
// Each provides entry loads \`create<DiName>\` from its file; the suffix (Repository / Service / Mediator) decides
// the layer. Mediators get their validator from this module's schemas.js.
/** @type {import('../../types/contracts').ModuleManifest} */
module.exports = {
  name: '__name__',
  dependsOn: [],
  provides: {
    __camel__Repository: './repository.js',
    __camel__Service: './service.js',
    __camel__Mediator: './mediator.js'
  },
  routes: { file: './routes.js', prefix: '/api/v1/__name__', meta: { tag: '__name__', description: '__Pascal__ operations' } },
  publicRoutes: [],
  migrations: './migrations',
  models: './models'
  // Optional per-module transports (see modules/README.md): handler files loaded by core, each exporting a function of the container.
  // transports: { grpc: './grpc.js', socket: './socket.js', mqtt: './mqtt.js' }
};
`,

  'modules/__name__/routes.js': `const __camel__Controller = require('./controller');

// CRUD at /api/v1/__name__ (prefix and Swagger tag come from module.js)
const __camel__Routes = async (fastify) => {
  const security = [{ bearerAuth: [] }];
  const tags = ['__name__'];
  const idParams = {
    type: 'object',
    required: ['__camel__Id'],
    properties: { __camel__Id: { type: 'string', format: 'uuid' } }
  };

  fastify.post('/', {
    schema: { description: 'Create a __camel__', tags, security, body: { $ref: '__camel__Create#' }, response: { 201: { $ref: '__camel__Response' } } }
  }, __camel__Controller.create__Pascal__);

  fastify.get('/', {
    schema: { description: 'List __plural__', tags, security, response: { 200: { $ref: '__camel__ListResponse' } } }
  }, __camel__Controller.list__Plural__);

  fastify.get('/:__camel__Id', {
    schema: { description: 'Get a __camel__', tags, security, params: idParams, response: { 200: { $ref: '__camel__Response' } } }
  }, __camel__Controller.get__Pascal__);

  fastify.put('/:__camel__Id', {
    schema: { description: 'Update a __camel__', tags, security, params: idParams, body: { $ref: '__camel__Update#' }, response: { 200: { $ref: '__camel__Response' } } }
  }, __camel__Controller.update__Pascal__);

  fastify.delete('/:__camel__Id', {
    schema: { description: 'Delete a __camel__', tags, security, params: idParams }
  }, __camel__Controller.delete__Pascal__);
};

module.exports = __camel__Routes;
`,

  'modules/__name__/controller.js': `// Controllers only translate HTTP -> mediator contract: method(actor, { params, query, body }).
const __camel__Controller = {
  async create__Pascal__(request, reply) {
    const mediator = request.server.container.resolve('__camel__Mediator');
    const result = await mediator.create__Pascal__(request.user ?? null, { body: request.body });
    reply.code(201).send(result);
  },

  async list__Plural__(request, reply) {
    const mediator = request.server.container.resolve('__camel__Mediator');
    reply.send(await mediator.list__Plural__(request.user ?? null, { query: request.query }));
  },

  async get__Pascal__(request, reply) {
    const mediator = request.server.container.resolve('__camel__Mediator');
    reply.send(await mediator.get__Pascal__(request.user ?? null, { params: request.params }));
  },

  async update__Pascal__(request, reply) {
    const mediator = request.server.container.resolve('__camel__Mediator');
    reply.send(await mediator.update__Pascal__(request.user ?? null, { params: request.params, body: request.body }));
  },

  async delete__Pascal__(request, reply) {
    const mediator = request.server.container.resolve('__camel__Mediator');
    reply.send(await mediator.delete__Pascal__(request.user ?? null, { params: request.params }));
  }
};

module.exports = __camel__Controller;
`,

  'modules/__name__/mediator.js': `// @ts-check
const { ForbiddenError, UnauthorizedError } = require('../../core/errors/errors');

/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').Envelope} Envelope */

const isAdmin = (/** @type {Actor} */ actor) => actor?.role === 'admin';

// Transport-agnostic use-case layer: method(actor, { params, query, body }).
// Authorization (owner-or-admin) lives here; the service keeps business invariants only.
/** @param {{ __camel__Service: any, validator: any }} deps */
const create__Pascal__Mediator = ({ __camel__Service, validator }) => {
  /** @param {Actor} actor */
  const requireActor = (actor) => {
    if (!actor?.id) throw new UnauthorizedError('Authentication required');
    return actor;
  };

  // Loads the __camel__ (404 first) and requires the actor to own it or be an admin
  /** @param {Actor} actor @param {string} id @param {string} message */
  const loadFor = async (actor, id, message) => {
    requireActor(actor);
    const __camel__ = await __camel__Service.get__Pascal__ById(id);
    if (!isAdmin(actor) && __camel__.ownerId !== actor?.id) throw new ForbiddenError(message);
    return __camel__;
  };

  return {
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async create__Pascal__(actor, { body } = {}) {
      requireActor(actor);
      const data = await validator.validate(body, '__camel__Create');
      const __camel__ = await __camel__Service.create__Pascal__({ ...data, ownerId: actor?.id });
      return { success: true, data: __camel__, message: '__Pascal__ created successfully' };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async get__Pascal__(actor, { params: { __camel__Id } = {} } = {}) {
      const __camel__ = await loadFor(actor, __camel__Id, 'Unauthorized access to __camel__');
      return { success: true, data: __camel__ };
    },

    /**
     * Admins see everything, everyone else only their own.
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async list__Plural__(actor, { query = {} } = {}) {
      requireActor(actor);
      const { page = 1, limit = 20 } = query;
      const filters = isAdmin(actor) ? {} : { ownerId: actor?.id };
      const result = await __camel__Service.list__Plural__(filters, { page, limit });
      return {
        success: true,
        data: result.items,
        pagination: { page: result.page, limit, total: result.total, totalPages: result.totalPages }
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async update__Pascal__(actor, { params: { __camel__Id } = {}, body = {} } = {}) {
      await loadFor(actor, __camel__Id, 'Unauthorized to update this __camel__');
      const data = await validator.validate(body, '__camel__Update');
      const __camel__ = await __camel__Service.update__Pascal__(__camel__Id, data);
      return { success: true, data: __camel__, message: '__Pascal__ updated successfully' };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async delete__Pascal__(actor, { params: { __camel__Id } = {} } = {}) {
      await loadFor(actor, __camel__Id, 'Unauthorized to delete this __camel__');
      await __camel__Service.delete__Pascal__(__camel__Id);
      return { success: true, message: '__Pascal__ deleted successfully' };
    }
  };
};

module.exports = { create__Pascal__Mediator };
`,

  'modules/__name__/service.js': `const { NotFoundError } = require('../../core/errors/errors');

// Business invariants only: no actor / authorization here (that lives in the mediator).
const create__Pascal__Service = ({ __camel__Repository }) => ({
  async create__Pascal__(data) {
    return __camel__Repository.create(data);
  },

  async get__Pascal__ById(id) {
    const __camel__ = await __camel__Repository.findById(id);
    if (!__camel__) throw new NotFoundError('__Pascal__ not found');
    return __camel__;
  },

  async list__Plural__(filters = {}, { page = 1, limit = 20 } = {}) {
    const result = await __camel__Repository.findAndCountAll(filters, {
      page,
      limit,
      order: [['createdAt', 'DESC']]
    });
    return {
      items: result.rows,
      total: result.count,
      page,
      totalPages: Math.ceil(result.count / limit)
    };
  },

  async update__Pascal__(id, data) {
    return __camel__Repository.update(id, data);
  },

  async delete__Pascal__(id) {
    return __camel__Repository.delete(id);
  }
});

module.exports = { create__Pascal__Service };
`,

  'modules/__name__/repository.js': `const { createBaseRepository } = require('../../core/db/base-repository');

const create__Pascal__Repository = ({ models }) => {
  const baseRepository = createBaseRepository(models.__Pascal__);

  return {
    ...baseRepository
    // add __camel__-specific queries here
  };
};

module.exports = { create__Pascal__Repository };
`,

  'modules/__name__/schemas.js': `// ajv JSON schemas of this module (added to the ajv + Fastify registries at boot; a duplicate $id fails boot).
// Keys must equal their $id, and $ids are prefixed with the module name. Keys ending in "Response" become
// response serializers; all others become request validators. The module's mediator validates with these.
const itemProperties = {
    id: { type: 'string' },
    ownerId: { type: 'string' },
    name: { type: 'string' },
    description: { type: ['string', 'null'] },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' }
};

const schemas = {
    __camel__Create: {
        $id: '__camel__Create',
        type: 'object',
        required: ['name'],
        additionalProperties: false,
        properties: {
            name: { type: 'string', minLength: 1, maxLength: 255 },
            description: { type: 'string' }
        }
    },

    __camel__Update: {
        $id: '__camel__Update',
        type: 'object',
        minProperties: 1,
        additionalProperties: false,
        properties: {
            name: { type: 'string', minLength: 1, maxLength: 255 },
            description: { type: 'string' }
        }
    },

    __camel__Response: {
        $id: '__camel__Response',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'object', properties: itemProperties }
        }
    },

    __camel__ListResponse: {
        $id: '__camel__ListResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: { type: 'object', properties: itemProperties } },
            pagination: {
                type: 'object',
                properties: {
                    page: { type: 'integer' },
                    limit: { type: 'integer' },
                    total: { type: 'integer' },
                    totalPages: { type: 'integer' }
                }
            }
        }
    }
};

module.exports = schemas;
`,

  'modules/__name__/models/__kebab__.js': `const { DataTypes } = require('sequelize');

// Same convention as core/db/models.js: export (sequelize) => Model, plus optional associate / dependsOn.
const define__Pascal__Model = (sequelize) => {
  const __Pascal__ = sequelize.define('__Pascal__', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    ownerId: {
      type: DataTypes.UUID,
      allowNull: false
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true
    }
  }, {
    tableName: '__table__',
    timestamps: true,
    indexes: [{ fields: ['ownerId'] }]
  });

  return __Pascal__;
};

// Run once every model is defined (src and modules)
define__Pascal__Model.associate = (models) => {
  models.User.hasMany(models.__Pascal__, { foreignKey: 'ownerId', as: '__plural__' });
  models.__Pascal__.belongsTo(models.User, { foreignKey: 'ownerId', as: 'owner' });
};
// Sync-order hint: parents are also derived from belongsTo associations
define__Pascal__Model.dependsOn = ['User'];

module.exports = define__Pascal__Model;
`,

  'modules/__name__/migrations/__timestamp__-create-__kebabPlural__.js': `'use strict';

// Mirrors models/__kebab__.js (table '__table__', FK ownerId -> users.id). Run by \`npm run db:migrate\`.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('__table__', {
      id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true, allowNull: false },
      ownerId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'NO ACTION'
      },
      name: { type: Sequelize.STRING, allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false }
    });

    await queryInterface.addIndex('__table__', ['ownerId'], { name: '__table___owner_id' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('__table__');
  }
};
`,

  'modules/__name__/README.md': `# __name__

__Pascal__ module (generated by \`npm run gen:module __name__\`).

| File | Role |
|---|---|
| \`index.js\` | Public facade: the only file other modules may require |
| \`module.js\` | Manifest: DI names, routes, public routes, migrations, models, event subscriptions |
| \`routes.js\`, \`controller.js\` | HTTP at \`/api/v1/__name__\` (transport only) |
| \`mediator.js\` | Use cases: authorization (owner or admin), validation, envelope |
| \`service.js\`, \`repository.js\` | Business rules; data access (core/db/base-repository) |
| \`schemas.js\` | ajv schemas, \`$id\` prefixed with \`__camel__\` |
| \`models/__kebab__.js\`, \`migrations/\` | Sequelize model and its migration (keep in sync) |

Next: edit the model, migration and schemas to the real fields, replace the generated authorization with the real
rules, extend \`__tests__/unit/__name__/mediator.test.js\`, then \`npm run db:migrate\`.
`,

  '__tests__/unit/__name__/mediator.test.js': `const { create__Pascal__Mediator } = require('../../../modules/__name__/mediator');
const { ForbiddenError, UnauthorizedError } = require('../../../core/errors/errors');

describe('__Pascal__Mediator authorization', () => {
  const owner = { id: 'u1', role: 'user' };
  const other = { id: 'u2', role: 'user' };
  const admin = { id: 'a1', role: 'admin' };
  const params = { params: { __camel__Id: 'w1' } };

  let __camel__Service;
  let validator;
  let mediator;

  beforeEach(() => {
    const item = { id: 'w1', ownerId: 'u1', name: 'n' };
    __camel__Service = {
      create__Pascal__: jest.fn().mockResolvedValue(item),
      get__Pascal__ById: jest.fn().mockResolvedValue(item),
      list__Plural__: jest.fn().mockResolvedValue({ items: [item], total: 1, page: 1, totalPages: 1 }),
      update__Pascal__: jest.fn().mockResolvedValue(item),
      delete__Pascal__: jest.fn().mockResolvedValue(true)
    };
    validator = { validate: jest.fn(async (data) => structuredClone(data)) };
    mediator = create__Pascal__Mediator({ __camel__Service, validator });
  });

  it('requires an actor to create and stamps ownerId', async () => {
    await expect(mediator.create__Pascal__(null, { body: { name: 'n' } })).rejects.toBeInstanceOf(UnauthorizedError);
    await mediator.create__Pascal__(owner, { body: { name: 'n' } });
    expect(__camel__Service.create__Pascal__).toHaveBeenCalledWith({ name: 'n', ownerId: 'u1' });
  });

  it('lets the owner and admins read, rejects other users', async () => {
    await expect(mediator.get__Pascal__(owner, params)).resolves.toMatchObject({ success: true });
    await expect(mediator.get__Pascal__(admin, params)).resolves.toMatchObject({ success: true });
    await expect(mediator.get__Pascal__(other, params)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('restricts update and delete to owner or admin', async () => {
    await expect(mediator.update__Pascal__(other, { ...params, body: { name: 'x' } })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mediator.update__Pascal__(owner, { ...params, body: { name: 'x' } })).resolves.toMatchObject({ success: true });
    await expect(mediator.delete__Pascal__(other, params)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mediator.delete__Pascal__(admin, params)).resolves.toMatchObject({ success: true });
  });

  it('scopes listing to the owner unless admin', async () => {
    await mediator.list__Plural__(owner, { query: {} });
    expect(__camel__Service.list__Plural__).toHaveBeenLastCalledWith({ ownerId: 'u1' }, { page: 1, limit: 20 });
    await mediator.list__Plural__(admin, { query: {} });
    expect(__camel__Service.list__Plural__).toHaveBeenLastCalledWith({}, { page: 1, limit: 20 });
  });
});
`
};

// The folder name is plural (it is the URL); the entity names (model, table, DI names) derive from its singular,
// so `invoices` gives model Invoice and table invoices, not Invoices / invoiceses. A singular name is kept as is.
const singularize = (w) => {
  if (/[^aeiou]ies$/.test(w)) return `${w.slice(0, -3)}y`; // categories -> category
  if (/(ss|x|z|ch|sh|us)es$/.test(w)) return w.slice(0, -2); // addresses, boxes, statuses
  if (/(ss|us|is)$/.test(w)) return w; // class, status, analysis are already singular
  if (/s$/.test(w)) return w.slice(0, -1); // invoices -> invoice
  return w;
};
const singularName = (name) => {
  const parts = name.split('-');
  parts[parts.length - 1] = singularize(parts[parts.length - 1]);
  return parts.join('-');
};

const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const render = (template, vars) => template.replace(/__(\w+?)__/g, (m, k) => (k in vars ? vars[k] : m));

/**
 * Insert `name` in the registry source. Throws (nothing written) when the shape is not the expected
 * `const modules = [\n  'a',\n  'b',\n];` or the name is already registered.
 */
const patchRegistry = (source, name) => {
  const match = REGISTRY_SHAPE.exec(source);
  if (!match) {
    throw new Error("modules/registry.js has an unexpected shape (expected `const modules = [` with one quoted name per line, then `];`); add the module by hand");
  }
  if (match[2].split('\n').includes(`  '${name}',`)) throw new Error(`"${name}" is already in modules/registry.js`);
  return source.slice(0, match.index) + match[1] + match[2] + `  '${name}',\n` + match[3] + source.slice(match.index + match[0].length);
};

/**
 * Create modules/<name>/ (+ unit test) under `root` and register it. Refuses an invalid name or an existing folder.
 * @returns {{ created: string[] }}
 */
const genModule = (name, root = ROOT) => {
  if (!KEBAB.test(String(name))) throw new Error(`Invalid module name "${name}": use kebab-case (^[a-z][a-z0-9]*(-[a-z0-9]+)*$)`);
  const moduleDir = path.join(root, 'modules', name);
  if (fs.existsSync(moduleDir)) throw new Error(`modules/${name} already exists`);
  const registryFile = path.join(root, 'modules', 'registry.js');
  if (!fs.existsSync(registryFile)) throw new Error('modules/registry.js not found');
  const patched = patchRegistry(fs.readFileSync(registryFile, 'utf8'), name); // validated before anything is written

  const kebab = singularName(name);
  const vars = { ...buildNames(kebab), name, kebab, timestamp: stamp() };
  const created = [];
  for (const [tplPath, tpl] of Object.entries(TEMPLATES)) {
    const rel = render(tplPath, vars);
    const abs = path.join(root, rel);
    if (fs.existsSync(abs)) throw new Error(`${rel} already exists`);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, render(tpl, vars), { flag: 'wx' });
    created.push(rel);
  }
  fs.writeFileSync(registryFile, patched);
  created.push('modules/registry.js (patched)');
  return { created };
};

if (require.main === module) {
  const name = process.argv[2];
  if (!name || name.startsWith('-')) {
    console.error('Usage: npm run gen:module <plural-kebab-name>   (e.g. invoices, product-categories)');
    process.exit(1);
  }
  try {
    const { created } = genModule(name);
    console.log(`Created ${created.length} item(s):\n${created.map((f) => `  + ${f}`).join('\n')}`);
    console.log('\nNext: edit the model/migration/schemas to the real fields, then `npm run db:migrate`.');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { genModule, patchRegistry, KEBAB, TEMPLATES };
