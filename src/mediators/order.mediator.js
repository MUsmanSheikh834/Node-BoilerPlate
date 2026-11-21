// @ts-check
/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').MediatorContext} MediatorContext */
/** @typedef {import('../../types/contracts').Envelope} Envelope */
const { Op } = require('sequelize');
const { ForbiddenError, UnauthorizedError, ValidationError } = require('../utils/errors');

// Sortable columns for order listings; anything else falls back to the default (createdAt DESC)
const SORTABLE_ORDER_FIELDS = ['createdAt', 'total', 'status', 'updatedAt'];

const isAdmin = (actor) => actor?.role === 'admin';
const isOwner = (actor, order) => !!actor && order.userId === actor.id;

// Transport-agnostic use-case layer: method(actor, { params, query, body }, ctx).
// Authorization (owner / role checks) lives here; the service keeps business invariants only.
/** @param {{ orderService: any, validator: any }} deps */
const createOrderMediator = ({ orderService, validator }) => {
  const requireAdmin = (actor, message) => {
    if (!isAdmin(actor)) throw new ForbiddenError(message);
  };

  // Loads the order (404 first) and requires the actor to own it, be an admin or hold one of extraRoles
  const loadOrderFor = async (actor, orderId, message, extraRoles = []) => {
    const order = await orderService.getOrderById(orderId);
    if (!isAdmin(actor) && !isOwner(actor, order) && !extraRoles.includes(actor?.role)) {
      throw new ForbiddenError(message);
    }
    return order;
  };

  return {
        // const userId = request.user?.id;
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async createOrder(actor, { body } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      const validatedData = await validator.validate(body, 'orderCreate');

        // // Validate request
        // const validatedData = await validator.validate(request.body, 'orderCreate');
      // Pricing adjustments are server-side concerns: only admins may set shipping/discount (all transports)
      if (actor.role !== 'admin') {
        delete validatedData.shipping;
        delete validatedData.discount;
      }

        // // Call service
      const order = await orderService.createOrder(actor.id, validatedData);

        // Format response
      return {
        success: true,
        data: order,
        message: 'Order created successfully'
      };
    },

        // const { orderId } = request.params;
        // const userId = request.user?.id;
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getOrder(actor, { params: { orderId } = {} } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      // Owner or admin
      const order = await loadOrderFor(actor, orderId, 'Unauthorized access to order');

        // // Validate UUID
        // if (!validator.isUUID(orderId)) {
        //   throw new Error('Invalid order ID format');
        // }
        // Call service (with ownership check for non-admins)
        // Format response
      return {
        success: true,
        data: order
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getOrderByNumber(actor, { params: { orderNumber } = {} } = {}) {
      const order = await orderService.getOrderByNumber(orderNumber);

        // Call service
      if (!isAdmin(actor) && !isOwner(actor, order)) {
        throw new ForbiddenError('Unauthorized access to order');
      }

        // Check ownership for non-admins
        // Format response
      return {
        success: true,
        data: order
      };
    },

        // const userId = request.user?.id;
        // const { page = 1, limit = 20, status } = request.query;
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async listOrders(actor, { query = {} } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      const { page = 1, limit = 20, status, userId, sortBy, sortOrder } = query;
      const sort = SORTABLE_ORDER_FIELDS.includes(sortBy) ? sortBy : 'createdAt';
      const direction = String(sortOrder).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

        // // For non-admins, only show their own orders
        // const targetUserId = request.user?.role === 'admin' && request.query.userId
        //   ? request.query.userId
        //   : userId;
      // Non-admins only see their own orders; admins may filter by userId
      const targetUserId = isAdmin(actor) && userId ? userId : actor.id;

        // Call service
      const result = await orderService.getUserOrders(targetUserId, {
        page: parseInt(page),
        limit: parseInt(limit),
        status,
        sortBy: sort,
        sortOrder: direction
      });

      return {
        success: true,
        data: result.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
        // Format response
          total: result.count,
          totalPages: Math.ceil(result.count / limit)
        }
      };
    },

    // async updateOrderStatus(request) {
    //   try {
    //     const { orderId } = request.params;
    //     const { status, metadata } = request.body;
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async updateOrderStatus(actor, { params: { orderId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Unauthorized to update order status');
      const validated = await validator.validate(body, 'orderUpdate');
      const { status, ...metadata } = validated;

    //     // Check admin authorization
    //     if (request.user?.role !== 'admin') {
    //       throw new Error('Unauthorized to update order status');
    //     }
      const order = await orderService.updateOrderStatus(orderId, status, metadata);

    //     // Validate status
    //     const validStatuses = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
    //     if (!validStatuses.includes(status)) {
    //       throw new Error('Invalid order status');
    //     }
    //     // Call service
    //     const order = await orderService.updateOrderStatus(orderId, status, metadata);
    //     // Format response
    //     return {
    //       success: true,
    //       data: order,
    //       message: `Order status updated to ${status}`
    //     };
    //   } catch (error) {
    //     logger.error('Update order status failed:', error);
    //     throw error;
    //   }
    // },
        // Call service
        // Format response
        // Validate payment data
        // Call service
        // Format response
      return {
        success: true,
        data: order,
        message: `Order status updated to ${status}`
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async processPayment(actor, { params: { orderId } = {}, body } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      const validatedPayment = await validator.validate(body, 'payment');

        // Call service
      // Owner or admin
      await loadOrderFor(actor, orderId, 'Unauthorized to pay for this order');
      const result = await orderService.processPayment(orderId, validatedPayment);

        // Format response
      return {
        success: true,
        data: result,
        message: 'Payment processed successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async cancelOrder(actor, { params: { orderId } = {}, body = {} } = {}) {
      // Owner or admin
      await loadOrderFor(actor, orderId, 'Unauthorized to cancel this order');
      const order = await orderService.cancelOrder(orderId, actor.id, body.reason);

        // Check admin authorization
        // Call service
        // Format response
      return {
        success: true,
        data: order,
        message: 'Order cancelled successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async processRefund(actor, { params: { orderId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Unauthorized to process refunds');

        // Check admin authorization
      const { reason } = body;
      if (!reason) {
        throw new ValidationError('Refund reason is required');
      }

        // Validate shipping data
      const result = await orderService.processRefund(orderId, reason);

        // Call service
        // Format response
      return {
        success: true,
        data: result,
        message: 'Refund processed successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async shipOrder(actor, { params: { orderId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Unauthorized to ship orders');

        // Check admin authorization or delivery partner role
      const { trackingNumber, carrier } = body;
      if (!trackingNumber || !carrier) {
        throw new ValidationError('Tracking number and carrier are required');
      }

        // Call service
      const order = await orderService.shipOrder(orderId, trackingNumber, carrier);

        // Format response
      return {
        success: true,
        data: order,
        message: 'Order shipped successfully'
      };
    },

        // Check admin authorization
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async markAsDelivered(actor, { params: { orderId } = {} } = {}) {
      // Admin or delivery partner
      if (!['admin', 'delivery'].includes(actor?.role)) {
        throw new ForbiddenError('Unauthorized to mark orders as delivered');
      }

      const order = await orderService.markAsDelivered(orderId);

        // Validate dates
        // Call service
        // Format response
      return {
        success: true,
        data: order,
        message: 'Order marked as delivered'
      };
    },

        // Check admin authorization
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getOrderStatistics(actor, { query = {} } = {}) {
      requireAdmin(actor, 'Unauthorized access to statistics');

      const { startDate, endDate } = query;

        // Build filters
      const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const end = endDate ? new Date(endDate) : new Date();
      if (endDate) end.setUTCHours(23, 59, 59, 999); // date-only value: include the whole end day

        // Get orders
      if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
        throw new ValidationError('Invalid date range');
      }

        // Format data
      const stats = await orderService.getOrderStatistics(start, end);

        // Format response
      return {
        success: true,
        data: stats
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async exportOrders(actor, { query = {} } = {}) {
      requireAdmin(actor, 'Unauthorized access');

        // This would typically integrate with shipping providers
        // For now, return mock tracking data
      const { format = 'json', status, startDate, endDate } = query;

        // Format response
      const filters = {};
      if (status) filters.status = status;
      if (startDate || endDate) {
        filters.createdAt = {};
        if (startDate) filters.createdAt[Op.gte] = new Date(startDate);
        if (endDate) {
          const end = new Date(endDate);
          end.setUTCHours(23, 59, 59, 999); // date-only value: include the whole end day
          filters.createdAt[Op.lte] = end;
        }
      }

      const orders = await orderService.listOrders(filters, { limit: 10000 });

      let exportData;
      switch (format) {
        case 'csv':
          exportData = this.convertOrdersToCSV(orders);
          break;
        case 'json':
        default:
          exportData = orders;
      }

      return {
        success: true,
        data: exportData,
        format,
        count: orders.length
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async trackOrder(actor, { params: { trackingNumber } = {} } = {}) {
      const order = await orderService.getOrderTracking(trackingNumber);

      // Owner, admin or delivery partner only
      if (!actor || (actor.role !== 'admin' && actor.role !== 'delivery' && order.userId !== actor.id)) {
        throw new ForbiddenError('Unauthorized access to order');
      }

      const metadata = order.metadata || {};
      const events = [];
      if (order.createdAt) events.push({ date: order.createdAt, status: 'Order placed' });
      if (order.processedAt) events.push({ date: order.processedAt, status: 'Order confirmed' });
      if (order.shippedAt) events.push({ date: order.shippedAt, status: 'Shipped' });
      if (order.deliveredAt) events.push({ date: order.deliveredAt, status: 'Delivered' });
      if (order.cancelledAt) events.push({ date: order.cancelledAt, status: 'Cancelled' });

      // Carrier fields are only filled when they were stored at shipping time; no live carrier integration exists
      const trackingInfo = {
        orderId: order.id,
        orderNumber: order.orderNumber,
        trackingNumber: order.trackingNumber,
        carrier: metadata.carrier || null,
        status: order.status,
        shippedAt: order.shippedAt || null,
        deliveredAt: order.deliveredAt || null,
        estimatedDelivery: metadata.estimatedDelivery || null,
        events
      };

      return {
        success: true,
        data: trackingInfo
      };
    },

    // Helper methods
    convertOrdersToCSV(orders) {
      if (orders.length === 0) return '';

      const headers = [
        'orderNumber',
        'status',
        'total',
        'currency',
        'paymentMethod',
        'paymentStatus',
        'createdAt'
      ];

      // Quote every field and neutralise spreadsheet formula injection
      const escape = (value) => {
        if (value === null || value === undefined) return '';
        let text = value instanceof Date ? value.toISOString() : String(value);
        if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
        return `"${text.replace(/"/g, '""')}"`;
      };

      const rows = orders.map(order =>
        headers.map(header => escape(order[header])).join(',')
      );

      return [headers.join(','), ...rows].join('\n');
    }
  };
};

module.exports = { createOrderMediator };
