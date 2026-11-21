const { NotFoundError } = require('../../core/errors/errors');

// Business invariants only: no actor / authorization here (that lives in the mediator).
const createProductService = ({ productRepository }) => ({
  async createProduct(data) {
    return productRepository.create(data);
  },

  async getProductById(id) {
    const product = await productRepository.findById(id);
    if (!product) throw new NotFoundError('Product not found');
    return product;
  },

  async listProducts(filters = {}, { page = 1, limit = 20 } = {}) {
    const result = await productRepository.findAndCountAll(filters, {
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

  async updateProduct(id, data) {
    return productRepository.update(id, data);
  },

  async deleteProduct(id) {
    return productRepository.delete(id);
  }
});

module.exports = { createProductService };
