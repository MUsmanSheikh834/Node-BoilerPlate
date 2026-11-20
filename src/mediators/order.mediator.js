const { Op } = require('sequelize');
const { logger } = require('../utils/logger');
const { ForbiddenError, ValidationError } = require('../utils/errors');

const createOrderMediator = ({ orderService, validator }) => {
  return {
    async createOrder(userId, validatedData) {
      try {
        // const userId = request.user?.id;

        // // Validate request
        // const validatedData = await validator.validate(request.body, 'orderCreate');

        // // Call service
        const order = await orderService.createOrder(userId, validatedData);

        // Format response
        return {
          success: true,
          data: order,
          message: 'Order created successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Order creation failed');
        throw error;
      }
    },

    async getOrder(metaData) {
      try {
        // const { orderId } = request.params;
        // const userId = request.user?.id;

        // // Validate UUID
        // if (!validator.isUUID(orderId)) {
        //   throw new Error('Invalid order ID format');
        // }

        const { userId, userRole, orderId } = metaData;
        // Call service (with ownership check for non-admins)
        const order = await orderService.getOrderById(
          orderId,
          userRole === 'admin' ? null : userId
        );

        // Format response
        return {
          success: true,
          data: order
        };

      } catch (error) {
        logger.error({ err: error }, 'Get order failed');
        throw error;
      }
    },

    async getOrderByNumber(request) {
      try {
        const { orderNumber } = request.params;

        // Call service
        const order = await orderService.getOrderByNumber(orderNumber);

        // Check ownership for non-admins
        if (request.user?.role !== 'admin' && order.userId !== request.user?.id) {
          throw new ForbiddenError('Unauthorized access to order');
        }

        // Format response
        return {
          success: true,
          data: order
        };

      } catch (error) {
        logger.error({ err: error }, 'Get order by number failed');
        throw error;
      }
    },

    async listOrders(metaData) {
      try {
        // const userId = request.user?.id;
        // const { page = 1, limit = 20, status } = request.query;

        // // For non-admins, only show their own orders
        // const targetUserId = request.user?.role === 'admin' && request.query.userId
        //   ? request.query.userId
        //   : userId;

        const { page = 1, limit = 20, status, targetUserId } = metaData;
        // Call service
        const result = await orderService.getUserOrders(targetUserId, {
          page: parseInt(page),
          limit: parseInt(limit),
          status
        });

        // Format response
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

      } catch (error) {
        logger.error({ err: error }, 'List orders failed');
        throw error;
      }
    },

    // async updateOrderStatus(request) {
    //   try {
    //     const { orderId } = request.params;
    //     const { status, metadata } = request.body;

    //     // Check admin authorization
    //     if (request.user?.role !== 'admin') {
    //       throw new Error('Unauthorized to update order status');
    //     }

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
    //     logger.error({ err: error }, 'Update order status failed');
    //     throw error;
    //   }
    // },

    async updateOrderStatus(orderId,status, metadata) {
      try {

        // Call service
        const order = await orderService.updateOrderStatus(orderId, status, metadata);

        // Format response
        return {
          success: true,
          data: order,
          message: `Order status updated to ${status}`
        };

      } catch (error) {
        logger.error({ err: error }, 'Update order status failed');
        throw error;
      }
    },
    async processPayment(request) {
      try {
        const { orderId } = request.params;
        const paymentData = request.body;

        // Validate payment data
        const validatedPayment = await validator.validate(paymentData, 'payment');

        // Call service
        // Owner-or-admin is enforced in the service
        const result = await orderService.processPayment(orderId, validatedPayment, request.user);

        // Format response
        return {
          success: true,
          data: result,
          message: 'Payment processed successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Process payment failed');
        throw error;
      }
    },

    async cancelOrder(orderId, userId, reason, userRole = null) {
      try {

        // Call service (owner or admin)
        const order = await orderService.cancelOrder(orderId, userId, reason, userRole);

        // Format response
        return {
          success: true,
          data: order,
          message: 'Order cancelled successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Cancel order failed');
        throw error;
      }
    },

    async processRefund(request) {
      try {
        const { orderId } = request.params;
        const { reason } = request.body;

        // Check admin authorization
        if (request.user?.role !== 'admin') {
          throw new ForbiddenError('Unauthorized to process refunds');
        }

        if (!reason) {
          throw new ValidationError('Refund reason is required');
        }

        // Call service
        const result = await orderService.processRefund(orderId, reason);

        // Format response
        return {
          success: true,
          data: result,
          message: 'Refund processed successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Process refund failed');
        throw error;
      }
    },

    async shipOrder(request) {
      try {
        const { orderId } = request.params;
        const { trackingNumber, carrier } = request.body;

        // Check admin authorization
        if (request.user?.role !== 'admin') {
          throw new ForbiddenError('Unauthorized to ship orders');
        }

        // Validate shipping data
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

      } catch (error) {
        logger.error({ err: error }, 'Ship order failed');
        throw error;
      }
    },

    async markAsDelivered(request) {
      try {
        const { orderId } = request.params;

        // Check admin authorization or delivery partner role
        if (!['admin', 'delivery'].includes(request.user?.role)) {
          throw new ForbiddenError('Unauthorized to mark orders as delivered');
        }

        // Call service
        const order = await orderService.markAsDelivered(orderId);

        // Format response
        return {
          success: true,
          data: order,
          message: 'Order marked as delivered'
        };

      } catch (error) {
        logger.error({ err: error }, 'Mark as delivered failed');
        throw error;
      }
    },

    async getOrderStatistics(request) {
      try {
        // Check admin authorization
        if (request.user?.role !== 'admin') {
          throw new ForbiddenError('Unauthorized access to statistics');
        }

        const { startDate, endDate } = request.query;

        // Validate dates
        const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const end = endDate ? new Date(endDate) : new Date();
        if (endDate) end.setUTCHours(23, 59, 59, 999); // date-only value: include the whole end day

        if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
          throw new ValidationError('Invalid date range');
        }

        // Call service
        const stats = await orderService.getOrderStatistics(start, end);

        // Format response
        return {
          success: true,
          data: stats
        };

      } catch (error) {
        logger.error({ err: error }, 'Get order statistics failed');
        throw error;
      }
    },

    async exportOrders(request) {
      try {
        // Check admin authorization
        if (request.user?.role !== 'admin') {
          throw new ForbiddenError('Unauthorized access');
        }

        const { format = 'json', status, startDate, endDate } = request.query;

        // Build filters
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

        // Get orders
        const orders = await orderService.listOrders(filters, { limit: 10000 });

        // Format data
        let exportData;
        switch (format) {
          case 'csv':
            exportData = this.convertOrdersToCSV(orders);
            break;
          case 'json':
          default:
            exportData = orders;
        }

        // Format response
        return {
          success: true,
          data: exportData,
          format,
          count: orders.length
        };

      } catch (error) {
        logger.error({ err: error }, 'Order export failed');
        throw error;
      }
    },

    async trackOrder(request) {
      try {
        const { trackingNumber } = request.params;

        const order = await orderService.getOrderTracking(trackingNumber);

        // Owner, admin or delivery partner only
        const user = request.user;
        if (!user || (user.role !== 'admin' && user.role !== 'delivery' && order.userId !== user.id)) {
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

        // Format response
        return {
          success: true,
          data: trackingInfo
        };

      } catch (error) {
        logger.error({ err: error }, 'Track order failed');
        throw error;
      }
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
