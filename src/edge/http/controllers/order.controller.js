const {logger} = require("../../../utils/logger");
const { ValidationError } = require("../../../utils/errors");

const orderController = {
    async createOrder(request, reply){
        try {
            // const validator = request.server.container.resolve('orderValidator')
            // const validatedData = await validator.validate(request.body, 'orderCreate');

            const orderMediator = request.server.container.resolve('orderMediator');

            const userId = request.user?.id;
            const result = await orderMediator.createOrder(userId, request.body);

            reply.send(result);
        } catch (error) {
            logger.error(`Order creation failed: ${error}`)
            throw error;
        }
    },


    async getOrder(request, reply){
        try {
            // Ownership is always checked against the authenticated user, never a client-supplied id
            const userId = request.user.id;

            const orderId = request.params.orderId;
            const container = request.server.container;

            const userRole = request.user?.role;

            const orderMediator = container.resolve('orderMediator');
            const validator = container.resolve('orderValidator');
            // Validate UUID
            if (!validator.isUUID(userId)) {
                throw new ValidationError('Invalid user ID format');
            }

            const metaData = {
                userId, 
                userRole, 
                orderId
            }
            const result = await orderMediator.getOrder(metaData);
            reply.send(result);



        } catch (error) {
            logger.error(`Failed to get the order ${error}`)
            throw error
        }
    },

    async listOrders(request, reply){
        try {
            const userId = request.user?.id;
            const { page = 1, limit = 20, status } = request.query;

            // For non-admins, only show their own orders
            const targetUserId = request.user?.role === 'admin' && request.query.userId
            ? request.query.userId
            : userId;

            const container = request.server.container;
            const orderMediator = container.resolve('orderMediator');

            const metaData = {
                page, 
                limit, 
                status, 
                targetUserId
            }


            const result = await orderMediator.listOrders(metaData);
            reply.send(result);
        } catch (error) {
            logger.error(`Failed to get the orders ${error}`)
            throw error
        }
    },
    async updateOrder(request, reply){
      try {
      const { orderId } = request.params;
      const { status, metadata } = request.body;

      // Check admin authorization
    //   if (request.user?.role !== 'admin') {
    //     throw new Error('Unauthorized to update order status');
    //   }

      // Validate status
      const validStatuses = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
      if (!validStatuses.includes(status)) {
        throw new ValidationError('Invalid order status');
      }
      const container = request.server.container;
    //   const validator = container.resolve('orderValidator')
      const orderMediator = container.resolve('orderMediator')
    //   const validatedData = await validator.validate(request.body, 'orderUpdate');

      const result = await orderMediator.updateOrderStatus(orderId, status, metadata);
      reply.send(result);

      } catch (error) {
          logger.error('Update order status failed:', error);
          throw error;
      }
  },
  async cancelOrder(request, reply){
      try {
        const { orderId } = request.params;
        const { reason } = request.body;
        const userId = request.user?.id;

        if (!reason) {
            throw new ValidationError('Cancellation reason is required');
        }
        const orderMediator = request.server.container.resolve('orderMediator')
        const result = await orderMediator.cancelOrder(orderId, userId, reason)

        reply.send(result);

      } catch (error) {
          logger.error(`Failed to delete the order ${error}`)
          throw error
      }
  }
}

module.exports = orderController;