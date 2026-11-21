// @ts-check
const { ForbiddenError, NotFoundError, UnauthorizedError } = require('../utils/errors');

/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').Envelope} Envelope */

const isAdmin = (/** @type {Actor} */ actor) => actor?.role === 'admin';

// Transport-agnostic use-case layer: method(actor, { params, query, body }).
// Authorization lives here (catalog writes are admin-only, reads need any authenticated user); the service keeps business invariants only.
/** @param {{ productService: any, validator: any }} deps */
const createProductMediator = ({ productService, validator }) => {
  /** @param {Actor} actor */
  const requireActor = (actor) => {
    if (!actor?.id) throw new UnauthorizedError('Authentication required');
    return actor;
  };

  /** @param {Actor} actor @param {string} message */
  const requireAdmin = (actor, message) => {
    requireActor(actor);
    if (!isAdmin(actor)) throw new ForbiddenError(message);
  };

  return {
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async createProduct(actor, { body } = {}) {
      requireAdmin(actor, 'Only admins can create products');
      const data = await validator.validate(body, 'productCreate');
      const product = await productService.createProduct(data);
      return { success: true, data: product, message: 'Product created successfully' };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getProduct(actor, { params: { productId } = {} } = {}) {
      requireActor(actor);
      const product = await productService.getProductById(productId);
      // Inactive products are hidden from non-admins
      if (!isAdmin(actor) && !product.active) throw new NotFoundError('Product not found');
      return { success: true, data: product };
    },

    /**
     * Admins see everything, everyone else only active products.
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async listProducts(actor, { query = {} } = {}) {
      requireActor(actor);
      const { page = 1, limit = 20 } = query;
      const filters = isAdmin(actor) ? {} : { active: true };
      const result = await productService.listProducts(filters, { page, limit });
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
    async updateProduct(actor, { params: { productId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Only admins can update products');
      const data = await validator.validate(body, 'productUpdate');
      const product = await productService.updateProduct(productId, data);
      return { success: true, data: product, message: 'Product updated successfully' };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async deleteProduct(actor, { params: { productId } = {} } = {}) {
      requireAdmin(actor, 'Only admins can delete products');
      await productService.deleteProduct(productId);
      return { success: true, message: 'Product deleted successfully' };
    }
  };
};

module.exports = { createProductMediator };
