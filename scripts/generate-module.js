#!/usr/bin/env node
// generate-module.js - Generated file
// TODO: Implement generate-module.js
// Scaffolds a module following the repo conventions (see src/di/loader.js):
//   npm run generate:module -- <name>          e.g. invoice, "product-category"
// Creates (never overwrites) in src/: routes, controller, mediator, service, repository, model, schema.
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..', 'src');

const rawName = process.argv[2];
if (!rawName || rawName.startsWith('-')) {
  console.error('Usage: node scripts/generate-module.js <name>   (e.g. invoice, product-category)');
  process.exit(1);
}

const words = rawName.trim().split(/[^a-zA-Z0-9]+|(?<=[a-z0-9])(?=[A-Z])/).filter(Boolean);
if (!words.length || /^\d/.test(words[0])) {
  console.error(`Invalid module name "${rawName}": use letters/digits, starting with a letter`);
  process.exit(1);
}
const lower = words.map((w) => w.toLowerCase());
const camel = lower[0] + lower.slice(1).map((w) => w[0].toUpperCase() + w.slice(1)).join(''); // productCategory
const Pascal = camel[0].toUpperCase() + camel.slice(1); // ProductCategory
const kebab = lower.join('-'); // product-category (route prefix)
const table = `${lower.join('_')}s`; // product_categorys is crude; override in the model if needed

const files = {
  [`edge/http/routes/${camel}.routes.js`]: `const ${camel}Controller = require('../controllers/${camel}.controller');

const ${camel}Routes = async (fastify) => {
  fastify.get('/', {
    schema: { description: 'List ${camel} items', tags: ['${kebab}'], security: [{ bearerAuth: [] }] }
  }, ${camel}Controller.list);

  fastify.get('/:id', {
    schema: {
      description: 'Get a ${camel} by id',
      tags: ['${kebab}'],
      security: [{ bearerAuth: [] }],
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } }
    }
  }, ${camel}Controller.get);

  fastify.post('/', {
    schema: {
      description: 'Create a ${camel}',
      tags: ['${kebab}'],
      security: [{ bearerAuth: [] }],
      body: { $ref: '${camel}Create#' }
    }
  }, ${camel}Controller.create);
};

module.exports = ${camel}Routes;
`,

  [`edge/http/controllers/${camel}.controller.js`]: `const ${camel}Controller = {
  async list(request, reply) {
    const mediator = request.server.container.resolve('${camel}Mediator');
    return reply.send(await mediator.list(request.query));
  },

  async get(request, reply) {
    const mediator = request.server.container.resolve('${camel}Mediator');
    return reply.send(await mediator.get(request.params.id));
  },

  async create(request, reply) {
    const mediator = request.server.container.resolve('${camel}Mediator');
    return reply.code(201).send(await mediator.create(request.body));
  }
};

module.exports = ${camel}Controller;
`,

  [`mediators/${camel}.mediator.js`]: `const { logger } = require('../utils/logger');

// 'validator' is injected by src/di/loader.js (built from src/schemas/${camel}.schema.js)
const create${Pascal}Mediator = ({ ${camel}Service, validator }) => ({
  async list(query = {}) {
    const data = await ${camel}Service.list(query);
    return { success: true, data };
  },

  async get(id) {
    const data = await ${camel}Service.get(id);
    return { success: true, data };
  },

  async create(payload) {
    try {
      const validated = await validator.validate(payload, '${camel}Create');
      const data = await ${camel}Service.create(validated);
      return { success: true, data, message: '${Pascal} created successfully' };
    } catch (error) {
      logger.error({ err: error }, '${Pascal} creation failed');
      throw error;
    }
  }
});

module.exports = { create${Pascal}Mediator };
`,

  [`services/${camel}.service.js`]: `const { NotFoundError } = require('../utils/errors');

const create${Pascal}Service = ({ ${camel}Repository }) => ({
  async list(query = {}) {
    return ${camel}Repository.findAll({}, query);
  },

  async get(id) {
    const item = await ${camel}Repository.findById(id);
    if (!item) throw new NotFoundError('${Pascal} not found');
    return item;
  },

  async create(data) {
    return ${camel}Repository.create(data);
  }
});

module.exports = { create${Pascal}Service };
`,

  [`repositories/${camel}.repository.js`]: `const { createBaseRepository } = require('./base.repository');

const create${Pascal}Repository = ({ models }) => {
  const baseRepository = createBaseRepository(models.${Pascal});

  return {
    ...baseRepository
    // add ${camel}-specific queries here
  };
};

module.exports = { create${Pascal}Repository };
`,

  [`models/${camel}.model.js`]: `const { DataTypes } = require('sequelize');

const define${Pascal}Model = (sequelize) => {
  const ${Pascal} = sequelize.define('${Pascal}', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false
    }
  }, {
    tableName: '${table}',
    paranoid: true,
    timestamps: true
  });

  return ${Pascal};
};

module.exports = define${Pascal}Model;
`,

  [`schemas/${camel}.schema.js`]: `// Keys are registered as ajv validators ('*Response' keys become serializers); each schema needs a matching $id.
const schemas = {
  ${camel}Create: {
    $id: '${camel}Create',
    type: 'object',
    required: ['name'],
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 255 }
    }
  }
};

module.exports = schemas;
`
};

const created = [];
const skipped = [];
for (const [rel, content] of Object.entries(files)) {
  const target = path.join(SRC, rel);
  if (fs.existsSync(target)) {
    skipped.push(path.relative(process.cwd(), target));
    continue;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, { flag: 'wx' });
  created.push(path.relative(process.cwd(), target));
}

created.forEach((f) => console.log(`created  ${f}`));
skipped.forEach((f) => console.log(`skipped  ${f} (already exists)`));

console.log(`
Manual wiring (existing files are never modified):
  1. src/models/index.js   : models.${Pascal} = define${Pascal}Model(masterDb) (+ associations)
  2. src/validator/index.js: spread the new schema file into initializeSchemas()
  3. src/app.js            : add '${camel}' to routeModules (mounted at /api/v1/${camel})
  4. db/migrations         : npm run generate:migration -- create-${kebab}-table
`);
