const productController = require('../controllers/product.controller');

// CRUD at /api/v1/products (prefix/tag discovered by src/utils/discovery.js; override via meta)
const productsRoutes = async (fastify) => {
  const security = [{ bearerAuth: [] }];
  const idParams = {
    type: 'object',
    required: ['productId'],
    properties: { productId: { type: 'string', format: 'uuid' } }
  };

  fastify.post('/', {
    schema: {
      description: 'Create a product',
      tags: ['products'],
      security,
      body: { $ref: 'productCreate#' },
      response: { 201: { $ref: 'productResponse' } }
    }
  }, productController.createProduct);

  fastify.get('/', {
    schema: {
      description: 'List products',
      tags: ['products'],
      security,
      response: { 200: { $ref: 'productListResponse' } }
    }
  }, productController.listProducts);

  fastify.get('/:productId', {
    schema: {
      description: 'Get a product',
      tags: ['products'],
      security,
      params: idParams,
      response: { 200: { $ref: 'productResponse' } }
    }
  }, productController.getProduct);

  fastify.put('/:productId', {
    schema: {
      description: 'Update a product',
      tags: ['products'],
      security,
      params: idParams,
      body: { $ref: 'productUpdate#' },
      response: { 200: { $ref: 'productResponse' } }
    }
  }, productController.updateProduct);

  fastify.delete('/:productId', {
    schema: {
      description: 'Delete a product',
      tags: ['products'],
      security,
      params: idParams
    }
  }, productController.deleteProduct);
};

module.exports = productsRoutes;
module.exports.meta = { tag: 'products', description: 'Product operations', prefix: '/api/v1/products' };
