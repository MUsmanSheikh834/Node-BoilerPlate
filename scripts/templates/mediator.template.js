const create{{EntityName}}Mediator = (container) => {
  const { {{entityName}}Service } = container.resolveAll();
  const { logger } = container.resolve('logger');

  return {
    async create{{EntityName}}(validatedData) {
      try {
        const {{entityName}} = await {{entityName}}Service.create{{EntityName}}(validatedData);
        return {
          success: true,
          data: {{entityName}},
          message: '{{EntityName}} created successfully'
        };

      } catch (error) {
        logger.error(`{{EntityName}} creation failed: ${error}`);
        throw error;
      }
    },
    async get{{EntityName}}({{entityName}}Id) {
      try {
        const {{entityName}} = await {{entityName}}Service.get{{EntityName}}ById({{entityName}}Id);
        return {
          success: true,
          data: {{entityName}}
        };

      } catch (error) {
        logger.error(`Get {{entityName}} failed: ${error}`);
        throw error;
      }
    },
    async list{{EntityName}}s(filters) {
      try {
        const result = await {{entityName}}Service.getAll{{EntityName}}s(filters);
        return {
          success: true,
          data: result.{{entityName}}s,
          pagination: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: result.totalPages
          }
        };

      } catch (error) {
        logger.error(`List {{entityName}}s failed: ${error}`);
        throw error;
      }
    },
    async update{{EntityName}}({{entityName}}Id, validatedData) {
      try {
        const {{entityName}} = await {{entityName}}Service.update{{EntityName}}({{entityName}}Id, validatedData);
        return {
          success: true,
          data: {{entityName}},
          message: '{{EntityName}} updated successfully'
        };

      } catch (error) {
        logger.error(`{{EntityName}} update failed: ${error}`);
        throw error;
      }
    },
    async delete{{EntityName}}({{entityName}}Id) {
      try {
        await {{entityName}}Service.delete{{EntityName}}({{entityName}}Id);
        return {
          success: true,
          message: '{{EntityName}} deleted successfully'
        };

      } catch (error) {
        logger.error(`{{EntityName}} deletion failed: ${error}`);
        throw error;
      }
    },
  };
};

module.exports = create{{EntityName}}Mediator;
