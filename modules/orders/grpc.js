// gRPC handlers of the orders module (proto service app.OrderService), moved verbatim from src/edge/grpc/handlers.js
// (phase 5c). Every method needs a token (core wraps them with withAuth). Loaded through the manifest (`transports.grpc`).
const { logger } = require('../../core/logger/logger');
const { ValidationError } = require('../../core/errors/errors');
const { toGrpcError, toPlain, requireUser, stripDefaults } = require('../../core/transports/grpc/helpers');

const toProtoOrder = (order) => {
    if (!order) return null;
    const o = toPlain(order);
    return {
        id: o.id,
        orderNumber: o.orderNumber,
        userId: o.userId,
        status: o.status,
        total: o.total,
        currency: o.currency,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt
    };
}

const createGrpcHandlers = (container) => {
    const handlers = {

        // Order service handlers
        async GetOrder(call, callback) {
            try {
                const { orderId } = call.request;
                const user = requireUser(call);
                const orderMediator = container.resolve('orderMediator');

                // Ownership (non-admin) is enforced by the mediator/service against the authenticated user
                const returnedData = await orderMediator.getOrder(user, { params: { orderId } });

                callback(null, { order: toProtoOrder(returnedData.data) });
            } catch (error) {
                callback(toGrpcError(error));
            }
        },

        async CreateOrder(call, callback) {
            try {
                const { items, shippingAddress, paymentMethod } = stripDefaults(call.request);
                const user = requireUser(call);
                const orderMediator = container.resolve('orderMediator');
                const validator = container.resolve('orderValidator');

                // The order schema is strict: only forward the fields it knows, never a client-supplied userId.
                // Proto carries price as string; the schema expects a number.
                const rawData = {
                    items: (items || []).map(item => ({ ...item, price: Number(item.price) })),
                    shippingAddress,
                    paymentMethod
                };
                const orderData = await validator.validate(rawData, 'orderCreate');

                const returnedData = await orderMediator.createOrder(user, { body: orderData });

                callback(null, { order: toProtoOrder(returnedData.data) });
            } catch (error) {
                callback(toGrpcError(error));
            }
        },

        async CancelOrder(call, callback) {
            try {
                const { orderId, reason } = call.request;
                const user = requireUser(call);
                if (!reason) {
                    throw new ValidationError('Cancellation reason is required');
                }
                const orderMediator = container.resolve('orderMediator')
                const result = await orderMediator.cancelOrder(user, { params: { orderId }, body: { reason } })
                callback(null, {
                    success: result.success,
                    data: toProtoOrder(result.data),
                    message: result.message
                });

            } catch (error) {
                callback(toGrpcError(error));
            }
        },
        // Stream handlers
        async StreamOrders(call) {
            try {
                const user = requireUser(call);
                const orderMediator = container.resolve('orderMediator');
                const { userId, status } = call.request;

                // Non-admins can only stream their own orders
                const query = { limit: 100 };
                if (userId) query.userId = userId;
                if (status) query.status = status;

                // Page through all orders (mediator defaults to a single page of 20)
                for (let page = 1; !call.cancelled; page++) {
                    const returnedData = await orderMediator.listOrders(user, { query: { ...query, page } });
                    const { data: orders, pagination } = returnedData;

                    for (const order of orders) {
                        if (call.cancelled) return;
                        call.write({ order: toProtoOrder(order) });
                    }

                    if (!orders.length || page >= pagination.totalPages) break;
                }

                if (!call.cancelled) call.end();
            } catch (error) {
                if (!call.cancelled) call.destroy(toGrpcError(error));
            }
        },

        // Bidirectional streaming
        async OrderUpdates(call) {
            let orderMediator;
            try {
                orderMediator = container.resolve('orderMediator');
            } catch (error) {
                return call.destroy(toGrpcError(error));
            }

            // Process requests strictly in order; end the response only after pending updates finish
            let chain = Promise.resolve();
            let failed = false;

            call.on('data', (request) => {
                chain = chain.then(async () => {
                    if (failed || call.cancelled) return;
                    try {
                        // Changing an order's status is an admin operation
                        const admin = requireUser(call);
                        const { orderId, status } = request;
                        if (!orderId || !status) throw new ValidationError('orderId and status are required');

                        const { data: order } = await orderMediator.updateOrderStatus(admin, { params: { orderId }, body: { status, updatedBy: admin.id } });

                        call.write({ order: toProtoOrder(order) });
                    } catch (error) {
                        failed = true;
                        call.destroy(toGrpcError(error));
                    }
                });
            });

            call.on('end', () => {
                chain.then(() => { if (!failed && !call.cancelled) call.end(); });
            });

            call.on('cancelled', () => {
                failed = true;
                logger.debug('gRPC OrderUpdates cancelled by client');
            });

            call.on('error', (error) => {
                failed = true;
                logger.warn({ err: error }, 'gRPC OrderUpdates stream error');
            });
        }
    };
    return [{ service: 'app.OrderService', handlers }];
};

module.exports = createGrpcHandlers;
