const { Product } = require('../models');
const { createBaseRepository } = require('./base.repository');
const { cache } = require('../config/cache.config');
const { logger } = require('../utils/logger');
const { Op } = require('sequelize');

const createProductRepository = ({ models }) => {
  const Product = models.Product;
  const baseRepository = createBaseRepository(Product);

  return {
    ...baseRepository,

    // 🔹 Find product by SKU (unique identifier)
    async findBySKU(sku) {
      const cacheKey = `product:sku:${sku}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for product SKU: ${sku}`);
        return Product.build(cached, { isNewRecord: false });
      }

      const product = await Product.findOne({ where: { sku } });

      if (product) {
        await cache.set(cacheKey, product.toJSON(), 3600);
      }

      return product;
    },

    // 🔹 Find all products in a given category
    async findByCategory(categoryId, options = {}) {
      const cacheKey = `product:category:${categoryId}`;

      if (!options.skipCache) {
        const cached = await cache.get(cacheKey);
        if (cached) {
          logger.debug(`Cache hit for category: ${categoryId}`);
          return cached;
        }
      }

      const products = await baseRepository.findAll(
        { categoryId },
        options
      );

      if (products && !options.skipCache) {
        await cache.set(cacheKey, products, 600); // cache 10 min
      }

      return products;
    },

    // 🔹 Search products by name or description
    async searchProducts(searchTerm, options = {}) {
      return baseRepository.findAll({
        [Op.or]: [
          { name: { [Op.like]: `%${searchTerm}%` } },
          { description: { [Op.like]: `%${searchTerm}%` } }
        ]
      }, options);
    },

    // 🔹 Get products that are low in stock
    async findLowStock(threshold = 5, options = {}) {
      return baseRepository.findAll(
        { stock: { [Op.lt]: threshold } },
        options
      );
    },

    // 🔹 Get top-selling products (example: based on sales count)
    async getTopSelling(limit = 10) {
      return Product.findAll({
        order: [['salesCount', 'DESC']],
        limit
      });
    }
  };
};

module.exports = { createProductRepository };
