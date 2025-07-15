const {logger} = require("../../../utils/logger");

const orderController = {
    async createOrder(request){
        try {
            const validator = request.server.container.resolve('orderValidator')
            const validatedData = await validator.validate(request.body, 'orderCreate');

            const orderMediator = request.server.container.resolve('orderMediator');

            const userId = request.user?.id;
            const result = await orderMediator.createOrder(userId, validatedData );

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
    }
}

module.exports = orderController;