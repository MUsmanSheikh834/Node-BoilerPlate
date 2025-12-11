const { logger } = require("../../../utils/logger");

const {{entityName}}Controller = {
  //create
  async create{{EntityName}}(request, reply) {
    try {
      const container = request.server.container;
      const {{entityName}}Mediator = container.resolve('{{entityName}}Mediator');

      const result = await {{entityName}}Mediator.create{{EntityName}}(request.body);
      reply.code(201).send(result);

    } catch (error) {
      logger.error(`Failed to create {{entityName}}: ${error}`);
      reply.code(500).send({ 
        success: false, 
        message: 'Failed to create {{entityName}}',
        error: error.message 
      });
    }
  },
   //Get by ID
  async get{{EntityName}}(request, reply) {
    try {
      const { id } = request.params;
      const container = request.server.container;
      const {{entityName}}Mediator = container.resolve('{{entityName}}Mediator');

      const result = await {{entityName}}Mediator.get{{EntityName}}(id);
      reply.send(result);

    } catch (error) {
      logger.error(`Failed to get {{entityName}}: ${error}`);
      reply.code(404).send({ 
        success: false, 
        message: '{{EntityName}} not found',
        error: error.message 
      });
    }
  },
  async list{{EntityName}}s(request, reply) {
    try {
      const { page = 1, limit = 20, status, search } = request.query;
      const container = request.server.container;
      const {{entityName}}Mediator = container.resolve('{{entityName}}Mediator');

      const result = await {{entityName}}Mediator.list{{EntityName}}s({ 
        page, 
        limit, 
        status, 
        search 
      });
      reply.send(result);

    } catch (error) {
      logger.error(`Failed to list {{entityName}}s: ${error}`);
      reply.code(500).send({ 
        success: false, 
        message: 'Failed to list {{entityName}}s',
        error: error.message 
      });
    }
  },
  //Update
  async update{{EntityName}}(request, reply) {
    try {
      const { id } = request.params;
      const container = request.server.container;
      const {{entityName}}Mediator = container.resolve('{{entityName}}Mediator');

      const result = await {{entityName}}Mediator.update{{EntityName}}(id, request.body);
      reply.send(result);

    } catch (error) {
      logger.error(`Failed to update {{entityName}}: ${error}`);
      reply.code(500).send({ 
        success: false, 
        message: 'Failed to update {{entityName}}',
        error: error.message 
      });
    }
  },
  //Delete
  async delete{{EntityName}}(request, reply) {
    try {
      const { id } = request.params;
      const container = request.server.container;
      const {{entityName}}Mediator = container.resolve('{{entityName}}Mediator');

      const result = await {{entityName}}Mediator.delete{{EntityName}}(id);
      reply.send(result);

    } catch (error) {
      logger.error(`Failed to delete {{entityName}}: ${error}`);
      reply.code(500).send({ 
        success: false, 
        message: 'Failed to delete {{entityName}}',
        error: error.message 
      });
    }
  },
};

module.exports = {{entityName}}Controller;
