const { requireRole } = require('../../../hooks/auth.hook');
const productController = require('../controllers/product.controller');

const productRoutes = async (fastify, options) => {
  /**
   * Create product (Admin only)
   */
  fastify.post('/', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Create a new product',
      tags: ['products'],
      security: [{ bearerAuth: [] }],
      body: { $ref: 'productCreate#' },
      response: {
        201: { $ref: 'productCreateResponse#' }
      }
    }
  }, productController.createProduct);

  /**
   * List products (Public)
   */
  fastify.get('/', {
    schema: {
      description: 'List all products',
      tags: ['products'],
      querystring: { $ref: 'productListQuery#' },
      response: {
        200: { $ref: 'productListResponse#' }
      }
    }
  }, productController.listProducts);

  /**
   * Get product by ID (Public)
   */
  fastify.get('/:productId', {
    schema: {
      description: 'Get product by ID',
      tags: ['products'],
      params: { $ref: 'productIdParam#' },
      response: {
        200: { $ref: 'productDetailResponse#' }
      }
    }
  }, productController.getProductById);

  /**
   * Update product (Admin only)
   */
  fastify.put('/:productId', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Update an existing product',
      tags: ['products'],
      security: [{ bearerAuth: [] }],
      params: { $ref: 'productIdParam#' },
      body: { $ref: 'productUpdate#' },
      response: {
        200: { $ref: 'productUpdateResponse#' }
      }
    }
  }, productController.updateProduct);

  /**
   * Delete product (Admin only)
   */
  fastify.delete('/:productId', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Delete product by ID',
      tags: ['products'],
      security: [{ bearerAuth: [] }],
      params: { $ref: 'productIdParam#' },
      response: {
        200: { $ref: 'productDeleteResponse#' }
      }
    }
  }, productController.deleteProduct);

  /**
   * Update stock (Admin only)
   */
  fastify.patch('/:productId/stock', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Update stock for a product',
      tags: ['products'],
      security: [{ bearerAuth: [] }],
      params: { $ref: 'productIdParam#' },
      body: { $ref: 'productStockUpdate#' },
      response: {
        200: { $ref: 'productStockUpdateResponse#' }
      }
    }
  }, productController.updateStock);

  /**
   * Product statistics (Admin only)
   */
  fastify.get('/statistics/overview', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Get product statistics',
      tags: ['products'],
      security: [{ bearerAuth: [] }],
      response: {
        200: { $ref: 'productStatisticsResponse#' }
      }
    }
  }, productController.getProductStatistics);

  /**
   * Export products (Admin only)
   */
  fastify.get('/export/data', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Export product data (JSON or CSV)',
      tags: ['products'],
      security: [{ bearerAuth: [] }],
      querystring: { $ref: 'productExportQuery#' }
    }
  }, async (request, reply) => {
    const { productMediator } = fastify.container.resolve('productMediator');
    const result = await productMediator.exportProducts(request);

    if (request.query.format === 'csv') {
      reply
        .header('Content-Type', 'text/csv')
        .header('Content-Disposition', 'attachment; filename="products.csv"')
        .send(result.data);
    } else {
      reply.send(result);
    }
  });
};

module.exports = productRoutes;
