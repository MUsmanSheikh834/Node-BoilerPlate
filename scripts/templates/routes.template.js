const {{entityName}}Controller = require('../controllers/{{entityName}}.controller');

const {{entityName}}Routes = async (fastify, options) => {
  // Create {{entityName}}
  fastify.post('/', {
    schema: {
      description: 'Create a new {{entityName}}',
      tags: ['{{entityName}}s'],
      security: [{ bearerAuth: [] }],
      body: {
        $ref: '{{entityName}}Create#'
      },
      response: {
        201: {
          $ref: '{{entityName}}Response#'
        }
      }
    }
  }, {{entityName}}Controller.create{{EntityName}});

  // Get {{entityName}} by ID
  fastify.get('/:id', {
    schema: {
      description: 'Get {{entityName}} by ID',
      tags: ['{{entityName}}s'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' }
        }
      },
      response: {
        200: {
          $ref: '{{entityName}}Response#'
        }
      }
    }
  }, {{entityName}}Controller.get{{EntityName}});

  // List {{entityName}}s
  fastify.get('/', {
    schema: {
      description: 'List all {{entityName}}s',
      tags: ['{{entityName}}s'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          status: { type: 'string', enum: ['active', 'inactive'] },
          search: { type: 'string' }
        }
      },
      response: {
        200: {
          $ref: '{{entityName}}ListResponse#'
        }
      }
    }
  }, {{entityName}}Controller.list{{EntityName}}s);

  // Update {{entityName}}
  fastify.put('/:id', {
    schema: {
      description: 'Update {{entityName}}',
      tags: ['{{entityName}}s'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' }
        }
      },
      body: {
        $ref: '{{entityName}}Update#'
      },
      response: {
        200: {
          $ref: '{{entityName}}Response#'
        }
      }
    }
  }, {{entityName}}Controller.update{{EntityName}});

  // Delete {{entityName}}
  fastify.delete('/:id', {
    schema: {
      description: 'Delete {{entityName}}',
      tags: ['{{entityName}}s'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' }
          }
        }
      }
    }
  }, {{entityName}}Controller.delete{{EntityName}});
};

module.exports = {{entityName}}Routes;
