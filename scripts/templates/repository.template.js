const { createBaseRepository } = require('./index');
const { cache } = require('../config/cache.config');
const { logger } = require('../utils/logger');

const create{{EntityName}}Repository = (container) => {
  const { masterModels } = container.resolve('models');
  const { getDatabase } = container.resolve('database');
  const {{EntityName}} = masterModels.{{EntityName}};
  const baseRepository = createBaseRepository({{EntityName}}, getDatabase);

  return {
    ...baseRepository,
    async softDelete(id) {
      const result = await baseRepository.delete(id);
      await this.invalidateCache();
      return result;
    }
  };
};

module.exports = create{{EntityName}}Repository;
