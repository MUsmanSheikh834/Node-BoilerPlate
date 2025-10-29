const {logger} = require("../../../utils/logger");


const productController = {
    async createProduct(request, reply){
        try{
            const productMediator = request.server.container.resolve('productMediator');

            const userId = request.user?.id;
            const validatedData = request.body

            if (userId) validatedData.createdBy = userId;

            const result = await productMediator.createProduct(validatedData);
            reply.send(result);
        }
        catch(err){
            logger.error(`Product creation failed: ${err}`)
            throw err;
        }
    },

    async getProductById(request, reply) {
      try {
        const { productId } = request.params;
        const container = request.server.container;
        const productMediator = container.resolve('productMediator');
        const validator = container.resolve('productValidator');

        if (!validator.isUUID(productId)) {
          throw new Error('Invalid product ID format');
        }

        const result = await productMediator.getProductById(productId);
        reply.send(result);
      } catch (err) {
        logger.error(`Failed to get product: ${err}`);
        throw err;
      }
    },


    async listProducts(request, reply) {
        try {
        const { page = 1, limit = 20, category, search, sortBy, sortOrder } = request.query;
        const container = request.server.container;
        const productMediator = container.resolve('productMediator');

        const result = await productMediator.listProducts({
            page,
            limit,
            category,
            search,
            sortBy,
            sortOrder
        });

        reply.send(result);
        } catch (error) {
        logger.error(`Failed to list products: ${error}`);
        throw error;
        }
    },

    async updateProduct(request, reply){
        try{
            const {productId} = request.params;
            const container = request.server.container;
            const productMediator = container.resolve('productMediator');
            const validator = container.resolve('productValidator');

            if (!validator.isUUID(productId)) {
                throw new Error('Invalid product ID format');
            }

            const result = await productMediator.updateProduct(productId, request.body);
            reply.send(result);

        } catch (error) {
            logger.error(`Failed to update product: ${error}`);
            throw error;
        }
    },

    async deleteProduct(request, reply) {
    try {
      const { productId } = request.params;
      const container = request.server.container;
      const productMediator = container.resolve('productMediator');
      const validator = container.resolve('productValidator');

      if (!validator.isUUID(productId)) {
        throw new Error('Invalid product ID format');
      }

      const result = await productMediator.deleteProduct(productId);
      reply.send(result);

    } catch (error) {
      logger.error(`Failed to delete product: ${error}`);
      throw error;
    }
  },

  async updateStock(request, reply) {
    try {
      const { productId } = request.params;
      const { quantityChange } = request.body;

      const container = request.server.container;
      const productMediator = container.resolve('productMediator');
      const validator = container.resolve('productValidator');

      if (!validator.isUUID(productId)) {
        throw new Error('Invalid product ID format');
      }

      const result = await productMediator.updateStock(productId, quantityChange);
      reply.send(result);

    } catch (error) {
      logger.error(`Failed to update product stock: ${error}`);
      throw error;
    }
  },

  async getProductStatistics(request, reply) {
    try {
      const { startDate, endDate } = request.query;

      const container = request.server.container;
      const productMediator = container.resolve('productMediator');

      const result = await productMediator.getProductStatistics({ startDate, endDate });
      reply.send(result);

    } catch (error) {
      logger.error(`Failed to get product statistics: ${error}`);
      throw error;
    }
  },

  async exportProducts(request, reply) {
    try {
      const { format = 'json', category } = request.query;

      const container = request.server.container;
      const productMediator = container.resolve('productMediator');

      const result = await productMediator.exportProducts({ format, category });

      
      if (format === 'csv') {
        reply.header('Content-Type', 'text/csv');
        reply.header('Content-Disposition', 'attachment; filename=products.csv');
      }

      reply.send(result.data);
    } catch (error) {
      logger.error(`Failed to export products: ${error}`);
      throw error;
    }
  }
};

module.exports = productController;
    



