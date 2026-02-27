const { createBaseRepository } = require("./index");

const createCategoryRepository = (container) => {
  const { masterModels } = container.resolve("models");
  const { getDatabase } = container.resolve("database");
  const { cache } = container.resolve("cache");
  const { logger } = container.resolve("logger");
  const Category = masterModels.Category;
  const baseRepository = createBaseRepository(Category, getDatabase);
  return {
    ...baseRepository,
    async create(name, description) {
      const category = await baseRepository.create({ name, description });
      if (category) {
        const cacheKey = `category:id:${category.id}`;
        await cache.set(cacheKey, category.toJSON());
        await cache.delete(`category:all`);
      }
      return category;
    },
    async createBulk(categories) {
      const createdCategories = await baseRepository.createBulk(categories);
      if (createdCategories && createdCategories.length > 0) {
        const cacheKeys = createdCategories.map(
          (cat) => `category:id:${cat.id}`,
        );
        await cache.setMany(
          cacheKeys,
          createdCategories.map((cat) => cat.toJSON()),
        );
        await cache.delete(`category:all`);
      }
      return createdCategories;
    },
    async findByName(name) {
      const cacheKey = `category:name:${name}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for category name: ${name}`);
        return cached;
      }
      const category = await Category.findOne({ where: { name } });
      if (!category) {
        logger.warn(`Category not found with name: ${name}`);
        return null;
      }
      if (category) {
        await cache.set(cacheKey, category.toJSON());
      }
      return category;
    },
    async findAllCategories() {
      const cacheKey = `category:all`;
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for all categories`);
        return cached;
      }
      const categories = await Category.findAll();
      if (!categories || categories.length === 0) {
        logger.warn(`No categories found`);
        return [];
      }
      await cache.set(
        cacheKey,
        categories.map((category) => category.toJSON()),
      );
      return categories;
    },
    async deleteById(id) {
      const result = await baseRepository.deleteById(id);
      if (result) {
        const cacheKey = `category:id:${id}`;
        await cache.delete(cacheKey);
        await cache.delete(`category:all`);
      }
      return result;
    },
    async updateById(id, updates) {
      const result = await baseRepository.updateById(id, updates);
      if (result) {
        const cacheKey = `category:id:${id}`;
        await cache.delete(cacheKey);
        await cache.delete(`category:all`);
      }
      return result;
    },
    async findByIds(ids) {
      const cacheKey = `category:ids:${ids.sort().join(",")}`;
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for category ids: ${ids}`);
        return cached;
      }
      const categories = await Category.findAll({ where: { id: ids } });
      if (!categories || categories.length === 0) {
        logger.warn(`No categories found for ids: ${ids}`);
        return [];
      }
      await cache.set(
        cacheKey,
        categories.map((category) => category.toJSON()),
      );
      return categories;
    },
    async findById(id) {
      const cacheKey = `category:id:${id}`;
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for category id: ${id}`);
        return cached;
      }
      const category = await baseRepository.findById(id);
      if (!category) {
        logger.warn(`Category not found with id: ${id}`);
        return null;
      }
      await cache.set(cacheKey, category.toJSON());
      return category;
    },
  };
};

module.exports = { createCategoryRepository };
