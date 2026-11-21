#!/usr/bin/env node
// generate-module.js
// Scaffolds a complete module that works with zero hand edits (everything is auto-discovered):
//   npm run generate:module <name>        e.g. widget, "product-category"
// Creates (never overwrites): routes, controller, mediator, service, repository, model, schema,
// a migration and a unit test skeleton. Remaining manual step: npm run db:migrate.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const pluralize = (w) => {
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/.test(w)) return `${w}es`;
  return `${w}s`;
};

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const camelOf = (ws) => ws[0] + ws.slice(1).map(cap).join('');

// Pure: derive every name variant from the raw CLI name. Returns null for an invalid name.
const buildNames = (rawName) => {
  const words = String(rawName || '').trim().split(/[^a-zA-Z0-9]+|(?<=[a-z0-9])(?=[A-Z])/).filter(Boolean);
  if (!words.length || /^\d/.test(words[0])) return null;
  const lower = words.map((w) => w.toLowerCase());
  const pluralWords = [...lower.slice(0, -1), pluralize(lower[lower.length - 1])];
  const camel = camelOf(lower);
  const plural = camelOf(pluralWords);
  return {
    camel, // productCategory
    Pascal: cap(camel), // ProductCategory
    plural, // productCategories
    Plural: cap(plural), // ProductCategories
    kebabPlural: pluralWords.join('-'), // product-categories (route prefix, migration file)
    table: pluralWords.join('_') // product_categories
  };
};

const TEMPLATES = {
  'src/edge/http/routes/__plural__.routes.js': `const __camel__Controller = require('../controllers/__camel__.controller');

// CRUD at /api/v1/__kebabPlural__ (prefix/tag discovered by src/utils/discovery.js; override via meta)
const __plural__Routes = async (fastify) => {
  const security = [{ bearerAuth: [] }];
  const idParams = {
    type: 'object',
    required: ['__camel__Id'],
    properties: { __camel__Id: { type: 'string', format: 'uuid' } }
  };

  fastify.post('/', {
    schema: {
      description: 'Create a __camel__',
      tags: ['__kebabPlural__'],
      security,
      body: { $ref: '__camel__Create#' },
      response: { 201: { $ref: '__camel__Response' } }
    }
  }, __camel__Controller.create__Pascal__);

  fastify.get('/', {
    schema: {
      description: 'List __plural__',
      tags: ['__kebabPlural__'],
      security,
      response: { 200: { $ref: '__camel__ListResponse' } }
    }
  }, __camel__Controller.list__Plural__);

  fastify.get('/:__camel__Id', {
    schema: {
      description: 'Get a __camel__',
      tags: ['__kebabPlural__'],
      security,
      params: idParams,
      response: { 200: { $ref: '__camel__Response' } }
    }
  }, __camel__Controller.get__Pascal__);

  fastify.put('/:__camel__Id', {
    schema: {
      description: 'Update a __camel__',
      tags: ['__kebabPlural__'],
      security,
      params: idParams,
      body: { $ref: '__camel__Update#' },
      response: { 200: { $ref: '__camel__Response' } }
    }
  }, __camel__Controller.update__Pascal__);

  fastify.delete('/:__camel__Id', {
    schema: {
      description: 'Delete a __camel__',
      tags: ['__kebabPlural__'],
      security,
      params: idParams
    }
  }, __camel__Controller.delete__Pascal__);
};

module.exports = __plural__Routes;
module.exports.meta = { tag: '__kebabPlural__', description: '__Pascal__ operations', prefix: '/api/v1/__kebabPlural__' };
`,

  'src/edge/http/controllers/__camel__.controller.js': `// Controllers only translate HTTP -> mediator contract: method(actor, { params, query, body }).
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

  'src/mediators/__camel__.mediator.js': `// @ts-check
const { ForbiddenError, UnauthorizedError } = require('../utils/errors');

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

  'src/services/__camel__.service.js': `const { NotFoundError } = require('../utils/errors');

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

  'src/repositories/__camel__.repository.js': `const { createBaseRepository } = require('./base.repository');

const create__Pascal__Repository = ({ models }) => {
  const baseRepository = createBaseRepository(models.__Pascal__);

  return {
    ...baseRepository
    // add __camel__-specific queries here
  };
};

module.exports = { create__Pascal__Repository };
`,

  'src/models/__camel__.model.js': `const { DataTypes } = require('sequelize');

// Discovered by src/utils/discovery.js: export (sequelize) => Model, plus optional associate / dependsOn.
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

// Run once every model is defined
define__Pascal__Model.associate = (models) => {
  models.User.hasMany(models.__Pascal__, { foreignKey: 'ownerId', as: '__plural__' });
  models.__Pascal__.belongsTo(models.User, { foreignKey: 'ownerId', as: 'owner' });
};
// Sync-order hint: parents are also derived from belongsTo associations
define__Pascal__Model.dependsOn = ['User'];

module.exports = define__Pascal__Model;
`,

  'src/schemas/__camel__.schema.js': `// Discovered by src/utils/discovery.js. Keys must be unique across all schema files and equal their $id.
// Keys ending in "Response" become response serializers; all others become request validators.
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

  'db/migrations/__timestamp__-create-__kebabPlural__.js': `'use strict';

// Mirrors src/models/__camel__.model.js (table '__table__', FK ownerId -> users.id)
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

  '__tests__/unit/mediators/__camel__.mediator.test.js': `const { create__Pascal__Mediator } = require('../../../src/mediators/__camel__.mediator');
const { ForbiddenError, UnauthorizedError } = require('../../../src/utils/errors');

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

const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);

const render = (template, vars) => template.replace(/__(\w+?)__/g, (m, k) => (k in vars ? vars[k] : m));

/**
 * Write the module files under `root`. Never overwrites: existing files (and an existing
 * create-<names> migration) are reported as skipped.
 * @returns {{ created: string[], skipped: string[] }}
 */
const generateModule = (rawName, root = ROOT) => {
  const names = buildNames(rawName);
  if (!names) throw new Error(`Invalid module name "${rawName}": use letters/digits, starting with a letter`);
  const vars = { ...names, timestamp: stamp() };
  const created = [];
  const skipped = [];

  const migrationsDir = path.join(root, 'db', 'migrations');
  const hasMigration = fs.existsSync(migrationsDir) &&
    fs.readdirSync(migrationsDir).some((f) => f.endsWith(`-create-${names.kebabPlural}.js`));

  for (const [tplPath, tpl] of Object.entries(TEMPLATES)) {
    const rel = render(tplPath, vars);
    const abs = path.join(root, rel);
    if (fs.existsSync(abs) || (tplPath.startsWith('db/migrations') && hasMigration)) {
      skipped.push(rel);
      continue;
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, render(tpl, vars), { flag: 'wx' });
    created.push(rel);
  }
  return { created, skipped };
};

if (require.main === module) {
  const rawName = process.argv[2];
  if (!rawName || rawName.startsWith('-')) {
    console.error('Usage: npm run generate:module <name>   (e.g. widget, product-category)');
    process.exit(1);
  }
  try {
    const { created, skipped } = generateModule(rawName);
    console.log(`Created ${created.length} file(s):\n${created.map((f) => `  + ${f}`).join('\n')}`);
    if (skipped.length) console.log(`Skipped (already exist):\n${skipped.map((f) => `  - ${f}`).join('\n')}`);
    console.log('\nRoutes, schemas, models, service, repository and mediator are auto-discovered: no wiring needed.');
    console.log('Remaining manual step: npm run db:migrate');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { generateModule, buildNames, pluralize };

// LEGACY: previous generator (controller+routes scaffold into src/ only, no discovery/migration/test); superseded by the generator above
// #!/usr/bin/env node
// // generate-module.js - Generated file
// // TODO: Implement generate-module.js
// // Scaffolds a module following the repo conventions (see src/di/loader.js):
// //   npm run generate:module -- <name>          e.g. invoice, "product-category"
// // Creates (never overwrites) in src/: routes, controller, mediator, service, repository, model, schema.
// const fs = require('fs');
// const path = require('path');
// 
// const SRC = path.resolve(__dirname, '..', 'src');
// 
// const rawName = process.argv[2];
// if (!rawName || rawName.startsWith('-')) {
//   console.error('Usage: node scripts/generate-module.js <name>   (e.g. invoice, product-category)');
//   process.exit(1);
// }
// 
// const words = rawName.trim().split(/[^a-zA-Z0-9]+|(?<=[a-z0-9])(?=[A-Z])/).filter(Boolean);
// if (!words.length || /^\d/.test(words[0])) {
//   console.error(`Invalid module name "${rawName}": use letters/digits, starting with a letter`);
//   process.exit(1);
// }
// const lower = words.map((w) => w.toLowerCase());
// const camel = lower[0] + lower.slice(1).map((w) => w[0].toUpperCase() + w.slice(1)).join(''); // productCategory
// const Pascal = camel[0].toUpperCase() + camel.slice(1); // ProductCategory
// const kebab = lower.join('-'); // product-category (route prefix)
// const table = `${lower.join('_')}s`; // product_categorys is crude; override in the model if needed
// 
// const files = {
//   [`edge/http/routes/${camel}.routes.js`]: `const ${camel}Controller = require('../controllers/${camel}.controller');
// 
// const ${camel}Routes = async (fastify) => {
//   fastify.get('/', {
//     schema: { description: 'List ${camel} items', tags: ['${kebab}'], security: [{ bearerAuth: [] }] }
//   }, ${camel}Controller.list);
// 
//   fastify.get('/:id', {
//     schema: {
//       description: 'Get a ${camel} by id',
//       tags: ['${kebab}'],
//       security: [{ bearerAuth: [] }],
//       params: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
//     }
//   }, ${camel}Controller.get);
// 
//   fastify.post('/', {
//     schema: {
//       description: 'Create a ${camel}',
//       tags: ['${kebab}'],
//       security: [{ bearerAuth: [] }],
//       body: { $ref: '${camel}Create#' }
//     }
//   }, ${camel}Controller.create);
// };
// 
// module.exports = ${camel}Routes;
// `,
// 
//   [`edge/http/controllers/${camel}.controller.js`]: `const ${camel}Controller = {
//   async list(request, reply) {
//     const mediator = request.server.container.resolve('${camel}Mediator');
//     return reply.send(await mediator.list(request.query));
//   },
// 
//   async get(request, reply) {
//     const mediator = request.server.container.resolve('${camel}Mediator');
//     return reply.send(await mediator.get(request.params.id));
//   },
// 
//   async create(request, reply) {
//     const mediator = request.server.container.resolve('${camel}Mediator');
//     return reply.code(201).send(await mediator.create(request.body));
//   }
// };
// 
// module.exports = ${camel}Controller;
// `,
// 
//   [`mediators/${camel}.mediator.js`]: `const { logger } = require('../utils/logger');
// 
// // 'validator' is injected by src/di/loader.js (built from src/schemas/${camel}.schema.js)
// const create${Pascal}Mediator = ({ ${camel}Service, validator }) => ({
//   async list(query = {}) {
//     const data = await ${camel}Service.list(query);
//     return { success: true, data };
//   },
// 
//   async get(id) {
//     const data = await ${camel}Service.get(id);
//     return { success: true, data };
//   },
// 
//   async create(payload) {
//     try {
//       const validated = await validator.validate(payload, '${camel}Create');
//       const data = await ${camel}Service.create(validated);
//       return { success: true, data, message: '${Pascal} created successfully' };
//     } catch (error) {
//       logger.error({ err: error }, '${Pascal} creation failed');
//       throw error;
//     }
//   }
// });
// 
// module.exports = { create${Pascal}Mediator };
// `,
// 
//   [`services/${camel}.service.js`]: `const { NotFoundError } = require('../utils/errors');
// 
// const create${Pascal}Service = ({ ${camel}Repository }) => ({
//   async list(query = {}) {
//     return ${camel}Repository.findAll({}, query);
//   },
// 
//   async get(id) {
//     const item = await ${camel}Repository.findById(id);
//     if (!item) throw new NotFoundError('${Pascal} not found');
//     return item;
//   },
// 
//   async create(data) {
//     return ${camel}Repository.create(data);
//   }
// });
// 
// module.exports = { create${Pascal}Service };
// `,
// 
//   [`repositories/${camel}.repository.js`]: `const { createBaseRepository } = require('./base.repository');
// 
// const create${Pascal}Repository = ({ models }) => {
//   const baseRepository = createBaseRepository(models.${Pascal});
// 
//   return {
//     ...baseRepository
//     // add ${camel}-specific queries here
//   };
// };
// 
// module.exports = { create${Pascal}Repository };
// `,
// 
//   [`models/${camel}.model.js`]: `const { DataTypes } = require('sequelize');
// 
// const define${Pascal}Model = (sequelize) => {
//   const ${Pascal} = sequelize.define('${Pascal}', {
//     id: {
//       type: DataTypes.UUID,
//       defaultValue: DataTypes.UUIDV4,
//       primaryKey: true
//     },
//     name: {
//       type: DataTypes.STRING,
//       allowNull: false
//     }
//   }, {
//     tableName: '${table}',
//     paranoid: true,
//     timestamps: true
//   });
// 
//   return ${Pascal};
// };
// 
// module.exports = define${Pascal}Model;
// `,
// 
//   [`schemas/${camel}.schema.js`]: `// Keys are registered as ajv validators ('*Response' keys become serializers); each schema needs a matching $id.
// const schemas = {
//   ${camel}Create: {
//     $id: '${camel}Create',
//     type: 'object',
//     required: ['name'],
//     additionalProperties: false,
//     properties: {
//       name: { type: 'string', minLength: 1, maxLength: 255 }
//     }
//   }
// };
// 
// module.exports = schemas;
// `
// };
// 
// const created = [];
// const skipped = [];
// for (const [rel, content] of Object.entries(files)) {
//   const target = path.join(SRC, rel);
//   if (fs.existsSync(target)) {
//     skipped.push(path.relative(process.cwd(), target));
//     continue;
//   }
//   fs.mkdirSync(path.dirname(target), { recursive: true });
//   fs.writeFileSync(target, content, { flag: 'wx' });
//   created.push(path.relative(process.cwd(), target));
// }
// 
// created.forEach((f) => console.log(`created  ${f}`));
// skipped.forEach((f) => console.log(`skipped  ${f} (already exists)`));
// 
// console.log(`
// Manual wiring (existing files are never modified):
//   1. src/models/index.js   : models.${Pascal} = define${Pascal}Model(masterDb) (+ associations)
//   2. src/validator/index.js: spread the new schema file into initializeSchemas()
//   3. src/app.js            : add '${camel}' to routeModules (mounted at /api/v1/${camel})
//   4. db/migrations         : npm run generate:migration -- create-${kebab}-table
// `);
// END LEGACY
