const { ValidationError } = require('../../core/errors/errors');

const orderController = {
            // LEGACY (old code): const validator = request.server.container.resolve('orderValidator')
            // LEGACY (old code): const validatedData = await validator.validate(request.body, 'orderCreate');
    async createOrder(request, reply) {
        const orderMediator = request.server.container.resolve('orderMediator');
        const result = await orderMediator.createOrder(request.user ?? null, { body: request.body });
        reply.code(201).send(result);
    },

    async getOrder(request, reply) {
        const container = request.server.container;
        // Validate UUID
        if (!container.resolve('orderValidator').isUUID(request.user.id)) {
            throw new ValidationError('Invalid user ID format');
        }
        const orderMediator = container.resolve('orderMediator');
        const result = await orderMediator.getOrder(request.user, { params: { orderId: request.params.orderId } });
        reply.send(result);
    },

    async listOrders(request, reply) {
        const orderMediator = request.server.container.resolve('orderMediator');
        const result = await orderMediator.listOrders(request.user ?? null, { query: request.query });
        reply.send(result);
    },

            // LEGACY (old code): For non-admins, only show their own orders
    async updateOrder(request, reply) {
        const { orderId } = request.params;
        const { status, metadata } = request.body;

        // Validate status
        const validStatuses = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'];
        if (!validStatuses.includes(status)) {
            throw new ValidationError('Invalid order status');
        }
        const orderMediator = request.server.container.resolve('orderMediator');
        const result = await orderMediator.updateOrderStatus(request.user ?? null, {
            params: { orderId },
            body: { ...metadata, status }
        });
        reply.send(result);
    },

      // LEGACY (old code): Check admin authorization
    // LEGACY (old code):   if (request.user?.role !== 'admin') {
    // LEGACY (old code):     throw new Error('Unauthorized to update order status');
    // LEGACY (old code):   }
    // LEGACY (old code):   const validator = container.resolve('orderValidator')
    // LEGACY (old code):   const validatedData = await validator.validate(request.body, 'orderUpdate');
    async cancelOrder(request, reply) {
        const { orderId } = request.params;
        const { reason } = request.body;

        if (!reason) {
            throw new ValidationError('Cancellation reason is required');
        }
        const orderMediator = request.server.container.resolve('orderMediator');
        const result = await orderMediator.cancelOrder(request.user ?? null, { params: { orderId }, body: { reason } });
        reply.send(result);
    }
}

module.exports = orderController;
