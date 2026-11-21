// Socket.IO handlers of the orders module, moved verbatim from src/edge/socketio/handlers.js (phase 5c):
// main namespace `order:*` events and the public `/tracking` namespace (`track:order`, no authentication).
// Loaded by core/transports/socketio/server.js through the manifest (`transports.socket`).
const { logger } = require('../../core/logger/logger');
const { ValidationError } = require('../../core/errors/errors');
const { toObject, logUnexpected, actorOf } = require('../../core/transports/socketio/helpers');

const createSocketHandlers = (io, container) => {
  const handlers = {
    async handleOrderCreate(socket, data) {
      try {
        // const validator = container.resolve('orderValidator');
        const parsedData = toObject(data);
        // const validatedData = await validator.validate(parsedData, 'orderCreate');

        const orderMediator = container.resolve('orderMediator');

        const result = await orderMediator.createOrder(actorOf(socket), { body: parsedData });

        socket.emit('order:create', result);

      } catch (error) {
        logUnexpected(error, 'Order creation error');
        socket.emit('error', { message: 'Cannot create order' });
      }
    },

    async handleGetOrder(socket, data) {
      try {

        const parsedData = toObject(data);

        const orderId = parsedData.orderId;

        const orderMediator = container.resolve('orderMediator');
        // const validator = container.resolve('orderValidator');
        // // Validate UUID
        // if (!validator.isUUID(userId)) {
        //     throw new Error('Invalid user ID format');
        // }

        const result = await orderMediator.getOrder(actorOf(socket), { params: { orderId } });

        socket.emit('order:get', result);

      } catch (error) {
        logUnexpected(error, 'Order get error');
        socket.emit('error', { message: 'Failed to get order' });
      }
    },

    async handleGetAllOrders(socket, data) {
      try {
        const parsedData = toObject(data);

        // LEGACY (old code): const parsedData = JSON.parse(data);
        const { page = 1, limit = 20, status } = parsedData;

        // LEGACY (old code): For non-admins, only show their own orders
        const orderMediator = container.resolve('orderMediator');

        const query = { page, limit, status, userId: parsedData.userId };

        const result = await orderMediator.listOrders(actorOf(socket), { query });
        socket.emit('order:getAll', result);

      } catch (error) {
        logUnexpected(error, 'Order get error');
        socket.emit('error', { message: 'Failed to get order' });
      }
    },

    async handleOrderTracking(socket, data) {
      try {
        // Verify user owns the order
        const { orderId } = toObject(data);
        // Verify the user owns the order (owner-or-admin enforced by the mediator)
        const { data: order } = await container.resolve('orderMediator').getOrder(actorOf(socket), { params: { orderId } });

        // Join order room for updates
        socket.join(`order:${orderId}`);

        // Send current order status
        socket.emit('order:status', {
          orderId: order.id,
          status: order.status,
          trackingNumber: order.trackingNumber,
          updatedAt: order.updatedAt
        });

        logger.debug({ socketId: socket.id, orderId }, 'Socket tracking order');
      } catch (error) {
        logger.error({ err: error }, 'Order tracking error');
        socket.emit('error', { message: 'Order not found or unauthorized' });
      }
    },

    async handleCancelOrder(socket, data) {
      try {
        const parsedData = toObject(data);

        const { orderId, reason } = parsedData;

        if (!reason) {
          throw new Error('Cancellation reason is required');
        }

        const orderMediator = container.resolve('orderMediator');
        const result = await orderMediator.cancelOrder(actorOf(socket), { params: { orderId }, body: { reason } });

        socket.emit('order:cancel', result);
        // legacy event name kept for existing clients
        socket.emit('order:delete', result);

      } catch (error) {
        logUnexpected(error, 'Order deleting error');
        socket.emit('error', { message: 'Order not found or unauthorized' });
      }
    },

    async handleOrderUpdate(socket, data) {
      try {
        const parseData = toObject(data)
        const { status, orderId, trackingNumber, carrier, notes } = parseData;
        // trackingNumber / carrier / notes are validated top-level fields; fold them into the status metadata
        const metadata = { ...(parseData.metadata || {}), ...(trackingNumber && { trackingNumber }), ...(carrier && { carrier }), ...(notes && { notes }) };
        if (!orderId) throw new ValidationError('orderId is required');

        // Check admin authorization
        // Validate status
        const validStatuses = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'];
        if (!validStatuses.includes(status)) {
          throw new Error('Invalid order status');
        }
        // const validator = container.resolve('orderValidator')
        const orderMediator = container.resolve('orderMediator')
        // const validatedData = await validator.validate(parseData, 'orderUpdate');

        const result = await orderMediator.updateOrderStatus(actorOf(socket), { params: { orderId }, body: { ...metadata, status } });

        // Emit update to all subscribers
        socket.server.to(`order:${orderId}`).emit('order:updated',
          result
        );

        // Publish to Redis for cross-instance communication
        // const { getRedisClient } = require('../../config/cache.config');
        // const publisher = getRedisClient();

        // await publisher.publish('socket:broadcast', JSON.stringify({
        //   type: 'order:status-changed',
        //   userId: result.userId,
        //   trackingNumber: result.trackingNumber,
        //   payload: {
        //     orderId: result.id,
        //     status: result.status,
        //     updatedAt: result.updatedAt
        //   }
        // }));

        socket.emit('order:update', { orderId });

      } catch (error) {
        logUnexpected(error, 'Order update error');
        socket.emit('error', { message: error.message });
      }
    },

    async handlePublicOrderTracking(socket, data) {
      try {
        const { trackingNumber } = toObject(data);
        if (typeof trackingNumber !== 'string' || !/^[A-Za-z0-9-]{3,64}$/.test(trackingNumber)) {
          throw new ValidationError('Invalid tracking number');
        }

        // Get tracking info (implement tracking service)
        const trackingInfo = {
          trackingNumber,
          status: 'in_transit',
          lastUpdate: new Date(),
          estimatedDelivery: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          events: [
            {
              status: 'picked_up',
              location: 'Origin Facility',
              timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000)
            },
            {
              status: 'in_transit',
              location: 'Distribution Center',
              timestamp: new Date()
            }
          ]
        };

        return trackingInfo;
      } catch (error) {
        logger.error({ err: error }, 'Public tracking error');
        throw error;
      }
    },

  };
  return {
    handlers,
    events: [
      { event: 'order:track', handle: (socket, data) => handlers.handleOrderTracking(socket, data) },
      { event: 'order:update', handle: (socket, data) => handlers.handleOrderUpdate(socket, data) },
      { event: 'order:create', handle: (socket, data) => handlers.handleOrderCreate(socket, data) },
      { event: 'order:get', handle: (socket, data) => handlers.handleGetOrder(socket, data) },
      { event: 'order:getAll', handle: (socket, data) => handlers.handleGetAllOrders(socket, data) },
      { event: 'order:cancel', handle: (socket, data) => handlers.handleCancelOrder(socket, data) }
    ],
    namespaces: {
      '/tracking': [
        {
          event: 'track:order',
          handle: async (socket, data) => {
            try {
              const trackingInfo = await handlers.handlePublicOrderTracking(socket, data);
              socket.emit('tracking:update', trackingInfo);

              // Join tracking room
              socket.join(`tracking:${trackingInfo.trackingNumber}`);
            } catch (_error) {
              socket.emit('error', { message: 'Invalid tracking number' });
            }
          }
        }
      ]
    }
  };
};

module.exports = createSocketHandlers;
