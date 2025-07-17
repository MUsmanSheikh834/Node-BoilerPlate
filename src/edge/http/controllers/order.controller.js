const {logger} = require("../../../utils/logger");

const orderController = {
    async createOrder(request){
        try {
            // const validator = request.server.container.resolve('orderValidator')
            // const validatedData = await validator.validate(request.body, 'orderCreate');

            const orderMediator = request.server.container.resolve('orderMediator');

            const userId = request.user?.id;
            const result = await orderMediator.createOrder(userId, request.body);

            return result;
        } catch (error) {
            logger.error(`Order creation failed: ${error}`)
            throw error;
        }
    },


    async getOrder(request){
        try {
            const userId = request.params.userId || request.user.id;

            const orderId = request.params.orderId || request.order.id;
            const container = request.server.container;

            const userRole = request.user?.role;

            const orderMediator = container.resolve('orderMediator');
            const validator = container.resolve('orderValidator');
            // Validate UUID
            if (!validator.isUUID(userId)) {
                throw new Error('Invalid user ID format');
            }

            const metaData = {
                userId, 
                userRole, 
                orderId
            }
            return await orderMediator.getOrder(metaData);



        } catch (error) {
            logger.error(`Failed to get the order ${error}`)
            throw error
        }
    },

    async listOrders(request){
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


            return await orderMediator.listOrders(metaData);
        } catch (error) {
            logger.error(`Failed to get the orders ${error}`)
            throw error
        }
    },
    async updateOrder(request){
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
        throw new Error('Invalid order status');
      }
      const container = request.server.container;
    //   const validator = container.resolve('orderValidator')
      const orderMediator = container.resolve('orderMediator')
    //   const validatedData = await validator.validate(request.body, 'orderUpdate');

      return await orderMediator.updateOrderStatus(orderId, status, metadata);

      } catch (error) {
          logger.error('Update order status failed:', error);
          throw error;
      }
  },
  async cancelOrder(request){
      try {
        const { orderId } = request.params;
        const { reason } = request.body;
        const userId = request.user?.id;

        if (!reason) {
            throw new Error('Cancellation reason is required');
        }
        const orderMediator = request.server.container.resolve('orderMediator')
        return await orderMediator.cancelOrder(orderId,userId)

      } catch (error) {
          logger.error(`Failed to delete the order ${error}`)
          throw error
      }
  }
}

module.exports = orderController;