// @ts-check
/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').MediatorContext} MediatorContext */
/** @typedef {import('../../types/contracts').Envelope} Envelope */
const { Op } = require('sequelize');
const { ForbiddenError, UnauthorizedError, ValidationError } = require('../../core/errors/errors');

// Sortable columns for order listings; anything else falls back to the default (createdAt DESC)
const SORTABLE_ORDER_FIELDS = ['createdAt', 'total', 'status', 'updatedAt'];

const isAdmin = (actor) => actor?.role === 'admin';
const isOwner = (actor, order) => !!actor && order.userId === actor.id;

// Transport-agnostic use-case layer: method(actor, { params, query, body }, ctx).
// Authorization (owner / role checks) lives here; the service keeps business invariants only.
/** @param {{ orderService: any, validator: any, auditService?: any }} deps */
const createOrderMediator = ({ orderService, validator, auditService = { record: () => {} } }) => {
  // Domain audit event (synchronous, never throws, not awaited); the actor is whoever called the use case
  const audit = (actor, action, orderId, extra = {}) => auditService.record({
    actor: { id: actor?.id ?? null, role: actor?.role, type: 'user' },
    action,
    resourceType: 'order',
    resourceId: orderId,
    ...extra
  });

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
        // LEGACY (old code): const userId = request.user?.id;
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async createOrder(actor, { body } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      const validatedData = await validator.validate(body, 'orderCreate');

        // LEGACY (old code): // Validate request
        // LEGACY (old code): const validatedData = await validator.validate(request.body, 'orderCreate');
      // Pricing adjustments are server-side concerns: only admins may set shipping/discount (all transports)
      if (actor.role !== 'admin') {
        delete validatedData.shipping;
        delete validatedData.discount;
      }

        // LEGACY (old code): // Call service
      const order = await orderService.createOrder(actor.id, validatedData);
      audit(actor, 'order.create', order?.id, { after: { status: order?.status, paymentStatus: order?.paymentStatus, total: order?.total } });

        // Format response
      return {
        success: true,
        data: order,
        message: 'Order created successfully'
      };
    },

        // LEGACY (old code): const { orderId } = request.params;
        // LEGACY (old code): const userId = request.user?.id;
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getOrder(actor, { params: { orderId } = {} } = {}) {
      if (!actor) throw new UnauthorizedError('Authentication required');
      // Owner or admin
      const order = await loadOrderFor(actor, orderId, 'Unauthorized access to order');

        // LEGACY (old code): // Validate UUID
        // LEGACY (old code): if (!validator.isUUID(orderId)) {
        // LEGACY (old code):   throw new Error('Invalid order ID format');
        // LEGACY (old code): }
        // LEGACY (old code): Call service (with ownership check for non-admins)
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

        // LEGACY (old code): Call service
      if (!isAdmin(actor) && !isOwner(actor, order)) {
        throw new ForbiddenError('Unauthorized access to order');
      }

        // LEGACY (old code): Check ownership for non-admins
        // Format response
      return {
        success: true,
        data: order
      };
    },

        // LEGACY (old code): const userId = request.user?.id;
        // LEGACY (old code): const { page = 1, limit = 20, status } = request.query;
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

        // LEGACY (old code): // For non-admins, only show their own orders
        // LEGACY (old code): const targetUserId = request.user?.role === 'admin' && request.query.userId
        // LEGACY (old code):   ? request.query.userId
        // LEGACY (old code):   : userId;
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
        // LEGACY (old code): Format response
          total: result.count,
          totalPages: Math.ceil(result.count / limit)
        }
      };
    },

    // LEGACY (old code): async updateOrderStatus(request) {
    // LEGACY (old code):   try {
    // LEGACY (old code):     const { orderId } = request.params;
    // LEGACY (old code):     const { status, metadata } = request.body;
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async updateOrderStatus(actor, { params: { orderId } = {}, body = {} } = {}) {
      requireAdmin(actor, 'Unauthorized to update order status');
      const validated = await validator.validate(body, 'orderUpdate');
      const { status, ...metadata } = validated;

    // LEGACY (old code):     // Check admin authorization
    // LEGACY (old code):     if (request.user?.role !== 'admin') {
    // LEGACY (old code):       throw new Error('Unauthorized to update order status');
    // LEGACY (old code):     }
      // Previous status for the audit trail (best effort: a lookup failure must not block the change)
      const previous = await orderService.getOrderById(orderId).catch(() => null);
      const order = await orderService.updateOrderStatus(orderId, status, metadata);
      audit(actor, 'order.status_change', orderId, { before: { status: previous?.status }, after: { status: order?.status ?? status } });

    // LEGACY (old code):     // Validate status
    // LEGACY (old code):     const validStatuses = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
    // LEGACY (old code):     if (!validStatuses.includes(status)) {
    // LEGACY (old code):       throw new Error('Invalid order status');
    // LEGACY (old code):     }
    // LEGACY (old code):     // Call service
    // LEGACY (old code):     const order = await orderService.updateOrderStatus(orderId, status, metadata);
    // LEGACY (old code):     // Format response
    // LEGACY (old code):     return {
    // LEGACY (old code):       success: true,
    // LEGACY (old code):       data: order,
    // LEGACY (old code):       message: `Order status updated to ${status}`
    // LEGACY (old code):     };
    // LEGACY (old code):   } catch (error) {
    // LEGACY (old code):     logger.error('Update order status failed:', error);
    // LEGACY (old code):     throw error;
    // LEGACY (old code):   }
    // LEGACY (old code): },
        // LEGACY (old code): Call service
        // LEGACY (old code): Format response
        // LEGACY (old code): Validate payment data
        // LEGACY (old code): Call service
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
      const before = await loadOrderFor(actor, orderId, 'Unauthorized to pay for this order');
      const result = await orderService.processPayment(orderId, validatedPayment);
      // No card data: only the resulting payment status and the gateway transaction id
      audit(actor, 'order.payment', orderId, { before: { paymentStatus: before?.paymentStatus }, after: { paymentStatus: 'paid' }, metadata: { transactionId: result?.transactionId } });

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
      const before = await loadOrderFor(actor, orderId, 'Unauthorized to cancel this order');
      const order = await orderService.cancelOrder(orderId, actor.id, body.reason);
      audit(actor, 'order.cancel', orderId, { before: { status: before?.status, paymentStatus: before?.paymentStatus }, after: { status: order?.status, paymentStatus: order?.paymentStatus }, metadata: { reason: body.reason } });

        // LEGACY (old code): Check admin authorization
        // LEGACY (old code): Call service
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

        // LEGACY (old code): Check admin authorization
      const { reason } = body;
      if (!reason) {
        throw new ValidationError('Refund reason is required');
      }

        // LEGACY (old code): Validate shipping data
      const result = await orderService.processRefund(orderId, reason);
      audit(actor, 'order.refund', orderId, { after: { status: 'refunded', paymentStatus: 'refunded' }, metadata: { reason, refundId: result?.refundId } });

        // LEGACY (old code): Call service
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

        // LEGACY (old code): Check admin authorization or delivery partner role
      const { trackingNumber, carrier } = body;
      if (!trackingNumber || !carrier) {
        throw new ValidationError('Tracking number and carrier are required');
      }

        // Call service
      const order = await orderService.shipOrder(orderId, trackingNumber, carrier);
      audit(actor, 'order.ship', orderId, { after: { status: order?.status ?? 'shipped' }, metadata: { trackingNumber, carrier } });

        // Format response
      return {
        success: true,
        data: order,
        message: 'Order shipped successfully'
      };
    },

        // LEGACY (old code): Check admin authorization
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
      audit(actor, 'order.deliver', orderId, { before: { status: 'shipped' }, after: { status: order?.status ?? 'delivered' } });

        // LEGACY (old code): Validate dates
        // LEGACY (old code): Call service
        // Format response
      return {
        success: true,
        data: order,
        message: 'Order marked as delivered'
      };
    },

        // LEGACY (old code): Check admin authorization
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getOrderStatistics(actor, { query = {} } = {}) {
      requireAdmin(actor, 'Unauthorized access to statistics');

      const { startDate, endDate } = query;

        // LEGACY (old code): Build filters
      const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const end = endDate ? new Date(endDate) : new Date();
      if (endDate) end.setUTCHours(23, 59, 59, 999); // date-only value: include the whole end day

        // LEGACY (old code): Get orders
      if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
        throw new ValidationError('Invalid date range');
      }

        // LEGACY (old code): Format data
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

        // LEGACY (old code): This would typically integrate with shipping providers
        // LEGACY (old code): For now, return mock tracking data
      const { format = 'json', status, startDate, endDate } = query;

        // LEGACY (old code): Format response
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
