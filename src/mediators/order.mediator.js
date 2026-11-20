const { Op } = require('sequelize');
const { ForbiddenError, UnauthorizedError, ValidationError } = require('../utils/errors');

const isAdmin = (actor) => actor?.role === 'admin';
const isOwner = (actor, order) => !!actor && order.userId === actor.id;

// Transport-agnostic use-case layer: method(actor, { params, query, body }, ctx).
// Authorization (owner / role checks) lives here; the service keeps business invariants only.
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
    async createOrder(actor, { body } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      const validatedData = await validator.validate(body, 'orderCreate');

      // Pricing adjustments are server-side concerns: only admins may set shipping/discount (all transports)
      if (actor.role !== 'admin') {
        delete validatedData.shipping;
        delete validatedData.discount;
      }

      const order = await orderService.createOrder(actor.id, validatedData);

      return {
        success: true,
        data: order,
        message: 'Order created successfully'
      };
    },

    async getOrder(actor, { params: { orderId } = {} } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      // Owner or admin
      const order = await loadOrderFor(actor, orderId, 'Unauthorized access to order');

      return {
        success: true,
        data: order
      };
    },

    async getOrderByNumber(actor, { params: { orderNumber } = {} } = {}) {
      const order = await orderService.getOrderByNumber(orderNumber);

      if (!isAdmin(actor) && !isOwner(actor, order)) {
        throw new ForbiddenError('Unauthorized access to order');
      }

      return {
        success: true,
        data: order
      };
    },

    async listOrders(actor, { query = {} } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      const { page = 1, limit = 20, status, userId } = query;

      // Non-admins only see their own orders; admins may filter by userId
      const targetUserId = isAdmin(actor) && userId ? userId : actor.id;

      const result = await orderService.getUserOrders(targetUserId, {
        page: parseInt(page),
        limit: parseInt(limit),
        status
      });

      return {
        success: true,
        data: result.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: result.count,
          totalPages: Math.ceil(result.count / limit)
        }
      };
    },

    async updateOrderStatus(actor, { params: { orderId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Unauthorized to update order status');
      const validated = await validator.validate(body, 'orderUpdate');
      const { status, ...metadata } = validated;

      const order = await orderService.updateOrderStatus(orderId, status, metadata);

      return {
        success: true,
        data: order,
        message: `Order status updated to ${status}`
      };
    },

    async processPayment(actor, { params: { orderId } = {}, body } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      const validatedPayment = await validator.validate(body, 'payment');

      // Owner or admin
      await loadOrderFor(actor, orderId, 'Unauthorized to pay for this order');
      const result = await orderService.processPayment(orderId, validatedPayment);

      return {
        success: true,
        data: result,
        message: 'Payment processed successfully'
      };
    },

    async cancelOrder(actor, { params: { orderId } = {}, body = {} } = {}) {
      // Owner or admin
      await loadOrderFor(actor, orderId, 'Unauthorized to cancel this order');
      const order = await orderService.cancelOrder(orderId, actor.id, body.reason);

      return {
        success: true,
        data: order,
        message: 'Order cancelled successfully'
      };
    },

    async processRefund(actor, { params: { orderId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Unauthorized to process refunds');

      const { reason } = body;
      if (!reason) {
        throw new ValidationError('Refund reason is required');
      }

      const result = await orderService.processRefund(orderId, reason);

      return {
        success: true,
        data: result,
        message: 'Refund processed successfully'
      };
    },

    async shipOrder(actor, { params: { orderId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Unauthorized to ship orders');

      const { trackingNumber, carrier } = body;
      if (!trackingNumber || !carrier) {
        throw new ValidationError('Tracking number and carrier are required');
      }

      const order = await orderService.shipOrder(orderId, trackingNumber, carrier);

      return {
        success: true,
        data: order,
        message: 'Order shipped successfully'
      };
    },

    async markAsDelivered(actor, { params: { orderId } = {} } = {}) {
      // Admin or delivery partner
      if (!['admin', 'delivery'].includes(actor?.role)) {
        throw new ForbiddenError('Unauthorized to mark orders as delivered');
      }

      const order = await orderService.markAsDelivered(orderId);

      return {
        success: true,
        data: order,
        message: 'Order marked as delivered'
      };
    },

    async getOrderStatistics(actor, { query = {} } = {}) {
      requireAdmin(actor, 'Unauthorized access to statistics');

      const { startDate, endDate } = query;

      const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const end = endDate ? new Date(endDate) : new Date();
      if (endDate) end.setUTCHours(23, 59, 59, 999); // date-only value: include the whole end day

      if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
        throw new ValidationError('Invalid date range');
      }

      const stats = await orderService.getOrderStatistics(start, end);

      return {
        success: true,
        data: stats
      };
    },

    async exportOrders(actor, { query = {} } = {}) {
      requireAdmin(actor, 'Unauthorized access');

      const { format = 'json', status, startDate, endDate } = query;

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
