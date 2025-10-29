const { v4: uuidv4 } = require('uuid');
const { publishToRabbit } = require('../config/queue.config');
const { logger } = require('../utils/logger');

const createProductService = ({ productRepository }) => {
  return {
    /**
     * Create a new product
     */
    async createProduct(productData) {
      try {
        // Check if product with same SKU exists
        if (productData.sku) {
          const existing = await productRepository.findBySKU(productData.sku);
          if (existing) {
            throw new Error('Product with this SKU already exists');
          }
        }

        // Generate unique product ID or code if needed
        const productCode = productData.code || `PRD-${uuidv4().slice(0, 8)}`;

        const product = await productRepository.create({
          ...productData,
          code: productCode,
        });

        // Publish events
        await publishToRabbit('events', 'product.created', {
          productId: product.id,
          name: product.name,
          timestamp: new Date(),
        });

        // await publishToKafka('product-events', {
        //   type: 'PRODUCT_CREATED',
        //   data: { productId: product.id, name: product.name },
        //   timestamp: new Date(),
        // });

        logger.info(`Product created successfully: ${product.id}`);
        return product;
      } catch (error) {
        logger.error('Error creating product:', error);
        throw error;
      }
    },

    /**
     * Get product by ID
     */
    async getProductById(productId) {
      const product = await productRepository.findById(productId);
      if (!product) throw new Error('Product not found');
      return product;
    },

    /**
     * Update product
     */
    async updateProduct(productId, updateData) {
      try {
        const existing = await productRepository.findById(productId);
        if (!existing) {
          throw new Error('Product not found');
        }

        const product = await productRepository.update(productId, updateData);

        // Publish update event
        await publishToRabbit('events', 'product.updated', {
          productId,
          changes: Object.keys(updateData),
          timestamp: new Date(),
        });

        logger.info(`Product updated successfully: ${productId}`);
        return product;
      } catch (error) {
        logger.error('Error updating product:', error);
        throw error;
      }
    },

    /**
     * Delete product
     */
    async deleteProduct(productId) {
      try {
        await productRepository.delete(productId);

        await publishToRabbit('events', 'product.deleted', {
          productId,
          timestamp: new Date(),
        });

        logger.info(`Product deleted successfully: ${productId}`);
        return true;
      } catch (error) {
        logger.error('Error deleting product:', error);
        throw error;
      }
    },

    /**
     * List products with pagination
     */
    async listProducts(filters = {}, options = {}) {
      const { page = 1, limit = 20, sort = 'createdAt', order = 'desc' } = options;
      const { category, search } = filters;

      const where = { };

      if (category) where.category = category;
      if (search) where.name = search; 

      const result = await productRepository.findAndCountAll(where, {page,limit,order: [[sort, order]]});

      return {
        products: result.rows,
        total: result.count,
        page,
        totalPages: Math.ceil(result.count / limit),
      };
    },

    /**
     * Search products by keyword (name/description)
     */
    async searchProducts(searchTerm, options = {}) {
      const products = await productRepository.searchProducts(searchTerm, options);
      return products;
    },

    /**
     * Find products by category
     */
    async getProductsByCategory(categoryId, options = {}) {
      const products = await productRepository.findByCategory(categoryId, options);
      return products;
    },

    /**
     * Get top-selling or featured products
     */
    async getTopSelling(limit = 10) {
      const products = await productRepository.getTopSelling(limit);
      return products;
    },

    /**
     * Get products that are low in stock
     */
    async getLowStockProducts(threshold = 5) {
      const products = await productRepository.findLowStock(threshold);
      return products;
    },
  };
};

module.exports = { createProductService };
