const { v4: uuidv4 } = require('uuid');
const { transaction: defaultTransaction } = require('../config/database.config');
const queue = require('../config/queue.config');
const { logger } = require('../utils/logger');
const { AppError, ValidationError, ForbiddenError, UnauthorizedError, NotFoundError, ConflictError } = require('../utils/errors');

// `transaction` is injectable so the service can be unit tested without a database
const createOrderService = ({ orderRepository, userRepository, paymentStrategy, notificationStrategy, transaction = defaultTransaction, publishToRabbit = queue.publishToRabbit, publishToKafka = queue.publishToKafka }) => {
  return {
    async createOrder(userId, orderData) {
      try {
        // Validate user
        const user = await userRepository.findById(userId);
        if (!user) {
          throw new NotFoundError('User not found');
        }

        // Validate order data
        this.validateOrderData(orderData);

        // Calculate totals
        const calculatedTotals = this.calculateOrderTotals(orderData.items, {
          shipping: orderData.shipping,
          discount: orderData.discount
        });

        // Create order with transaction
        const order = await transaction(async (t) => {
          const newOrder = await orderRepository.create({
            userId,
            orderNumber: uuidv4(),
            items: orderData.items,
            subtotal: calculatedTotals.subtotal,
            tax: calculatedTotals.tax,
            shipping: calculatedTotals.shipping,
            discount: calculatedTotals.discount,
            total: calculatedTotals.total,
            shippingAddress: orderData.shippingAddress,
            billingAddress: orderData.billingAddress || orderData.shippingAddress,
            paymentMethod: orderData.paymentMethod,
            notes: orderData.notes
          }, { transaction: t });

          return newOrder;
        });

        // Publish order created event
        await publishToRabbit('events', 'order.created', {
          orderId: order.id,
          userId: order.userId,
          total: order.total,
          timestamp: new Date()
        });

        await publishToKafka('order-events', {
          type: 'ORDER_CREATED',
          orderId: order.id,
          userId: order.userId,
          total: order.total,
          timestamp: new Date()
        });

        // Send order confirmation
        await notificationStrategy.execute('order-confirmation', {
          user,
          order
        });

        logger.info(`Order created successfully: ${order.id}`);
        return order;

      } catch (error) {
        logger.error('Error creating order:', error);
        throw error;
      }
    },

    async getOrderById(orderId, userId = null) {
      const order = await orderRepository.findById(orderId, {
        include: ['user']
      });

      if (!order) {
        throw new NotFoundError('Order not found');
      }

      // Check ownership if userId provided
      if (userId && order.userId !== userId) {
        throw new ForbiddenError('Unauthorized access to order');
      }

      return order;
    },

    async getOrderByNumber(orderNumber) {
      const order = await orderRepository.findByOrderNumber(orderNumber);
      if (!order) {
        throw new NotFoundError('Order not found');
      }
      return order;
    },

    async getUserOrders(userId, options = {}) {
      const user = await userRepository.findById(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      return orderRepository.findUserOrders(userId, options);
    },

    async listOrders(filters = {}, options = {}) {
      return orderRepository.findAll(filters, { limit: options.limit, order: [['createdAt', 'DESC']], skipCache: true });
    },

    async updateOrderStatus(orderId, status, metadata = {}) {
      try {
        // Row lock so concurrent status changes are serialized and validated against the current status
        const { order, updatedOrder } = await transaction(async (t) => {
          const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!order) {
            throw new NotFoundError('Order not found');
          }

          // Validate status transition
          this.validateStatusTransition(order.status, status);

          const updatedOrder = await orderRepository.updateOrderStatus(orderId, status, metadata, {
            transaction: t,
            lock: t.LOCK.UPDATE
          });
          return { order, updatedOrder };
        });

        // Publish status update event (after commit)
        await publishToRabbit('events', `order.${status}`, {
          orderId: order.id,
          previousStatus: order.status,
          newStatus: status,
          timestamp: new Date()
        });

        // Handle status-specific actions
        await this.handleStatusChange(updatedOrder, status);

        logger.info(`Order ${orderId} status updated to ${status}`);
        return updatedOrder;

      } catch (error) {
        logger.error('Error updating order status:', error);
        throw error;
      }
    },

    async processPayment(orderId, paymentData, user) {
      try {
        if (!user) {
          throw new UnauthorizedError('Authentication required');
        }

        // Lock the order row so two concurrent requests can't both pay it
        const { order, paymentResult } = await transaction(async (t) => {
          const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!order) {
            throw new NotFoundError('Order not found');
          }

          if (order.userId !== user.id && user.role !== 'admin') {
            throw new ForbiddenError('Unauthorized to pay for this order');
          }

          if (order.paymentStatus === 'paid') {
            throw new ConflictError('Order already paid');
          }

          if (order.status !== 'pending') {
            throw new ConflictError(`Order in status ${order.status} cannot be paid`);
          }

          // Process payment using strategy
          const paymentResult = await paymentStrategy.execute(order.paymentMethod, {
            order,
            paymentData
          });

          if (paymentResult.success) {
            await orderRepository.update(orderId, {
              paymentStatus: 'paid',
              status: 'confirmed',
              metadata: {
                ...order.metadata,
                paymentId: paymentResult.transactionId,
                paidAt: new Date()
              }
            }, { transaction: t });
          } else {
            // Record the failure; the error is thrown after commit so this update is kept
            await orderRepository.update(orderId, {
              paymentStatus: 'failed',
              metadata: {
                ...order.metadata,
                paymentError: paymentResult.error
              }
            }, { transaction: t });
          }

          return { order, paymentResult };
        });

        if (!paymentResult.success) {
          throw new AppError(`Payment failed: ${paymentResult.error}`, 402, 'PAYMENT_FAILED');
        }

        // Publish payment success event (after commit)
        await publishToRabbit('events', 'order.payment-received', {
          orderId: order.id,
          transactionId: paymentResult.transactionId,
          timestamp: new Date()
        });

        logger.info(`Payment processed for order: ${orderId}`);
        return paymentResult;

      } catch (error) {
        logger.error('Error processing payment:', error);
        throw error;
      }
    },

    async cancelOrder(orderId, userId, reason) {
      try {
        const { updatedOrder } = await transaction(async (t) => {
          const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!order) {
            throw new NotFoundError('Order not found');
          }

          // Check ownership
          if (order.userId !== userId) {
            throw new ForbiddenError('Unauthorized to cancel this order');
          }

          // Check if order can be cancelled
          if (!order.canBeCancelled()) {
            throw new ConflictError('Order cannot be cancelled in current status');
          }

          // Decide refund eligibility from the payment status BEFORE the status changes
          if (order.canBeRefunded()) {
            return this.refundInTransaction(order, 'Order cancelled by user', t, 'cancelled', {
              cancelledBy: userId,
              cancellationReason: reason
            });
          }

          const updatedOrder = await orderRepository.updateOrderStatus(orderId, 'cancelled', {
            cancelledBy: userId,
            cancellationReason: reason
          }, { transaction: t, lock: t.LOCK.UPDATE });
          return { updatedOrder };
        });

        // Publish cancellation event (after commit)
        await publishToRabbit('events', 'order.cancelled', {
          orderId,
          userId,
          reason,
          timestamp: new Date()
        });

        logger.info(`Order cancelled: ${orderId}`);
        return updatedOrder;

      } catch (error) {
        logger.error('Error cancelling order:', error);
        throw error;
      }
    },

    // Must run inside a transaction on an already locked order; refund + status/paymentStatus change are atomic
    async refundInTransaction(order, reason, t, newStatus, extraMetadata = {}) {
      const refundResult = await paymentStrategy.refund(order.paymentMethod, { order, reason });

      if (!refundResult.success) {
        throw new AppError(`Refund failed: ${refundResult.error}`, 502, 'REFUND_FAILED');
      }

      const updatedOrder = await orderRepository.update(order.id, {
        paymentStatus: 'refunded',
        status: newStatus,
        ...(newStatus === 'cancelled' && { cancelledAt: new Date() }),
        metadata: {
          ...order.metadata,
          ...extraMetadata,
          refundId: refundResult.refundId,
          refundedAt: new Date(),
          refundReason: reason
        }
      }, { transaction: t });

      return { updatedOrder, refundResult };
    },

    async processRefund(orderId, reason) {
      try {
        const { order, refundResult } = await transaction(async (t) => {
          const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
          if (!order) {
            throw new NotFoundError('Order not found');
          }

          if (!order.canBeRefunded()) {
            throw new ConflictError('Order cannot be refunded');
          }

          const { refundResult } = await this.refundInTransaction(order, reason, t, 'refunded');
          return { order, refundResult };
        });

        // Publish refund event (after commit)
        await publishToRabbit('events', 'order.refunded', {
          orderId: order.id,
          refundId: refundResult.refundId,
          amount: order.total,
          timestamp: new Date()
        });

        logger.info(`Refund processed for order: ${orderId}`);
        return refundResult;

      } catch (error) {
        logger.error('Error processing refund:', error);
        throw error;
      }
    },

    async getOrderStatistics(startDate, endDate) {
      const stats = await orderRepository.getOrderStatistics(startDate, endDate);
      const revenue = await orderRepository.getDailyRevenue(30);
      const topProducts = await orderRepository.getTopProducts(10);

      return {
        summary: stats,
        dailyRevenue: revenue,
        topProducts
      };
    },

    async shipOrder(orderId, trackingNumber, carrier) {
      try {
        const order = await orderRepository.findById(orderId);
        if (!order) {
          throw new NotFoundError('Order not found');
        }

        if (order.status !== 'processing') {
          throw new ConflictError('Order must be in processing status to ship');
        }

        const updatedOrder = await orderRepository.update(orderId, {
          status: 'shipped',
          trackingNumber,
          shippedAt: new Date(),
          metadata: {
            ...order.metadata,
            carrier
          }
        });

        // Send shipping notification
        const user = await userRepository.findById(order.userId);
        await notificationStrategy.execute('order-shipped', {
          user,
          order: updatedOrder,
          trackingNumber,
          carrier
        });

        // Publish shipping event
        await publishToRabbit('events', 'order.shipped', {
          orderId: order.id,
          trackingNumber,
          carrier,
          timestamp: new Date()
        });

        logger.info(`Order shipped: ${orderId}`);
        return updatedOrder;

      } catch (error) {
        logger.error('Error shipping order:', error);
        throw error;
      }
    },

    async markAsDelivered(orderId) {
      try {
        const order = await orderRepository.findById(orderId);
        if (!order) {
          throw new NotFoundError('Order not found');
        }

        if (order.status !== 'shipped') {
          throw new ConflictError('Order must be shipped before marking as delivered');
        }

        const updatedOrder = await orderRepository.updateOrderStatus(orderId, 'delivered', {
          deliveredAt: new Date()
        });

        // Send delivery confirmation
        const user = await userRepository.findById(order.userId);
        await notificationStrategy.execute('order-delivered', {
          user,
          order: updatedOrder
        });

        logger.info(`Order delivered: ${orderId}`);
        return updatedOrder;

      } catch (error) {
        logger.error('Error marking order as delivered:', error);
        throw error;
      }
    },

    validateOrderData(orderData) {
      if (!orderData.items || orderData.items.length === 0) {
        throw new ValidationError('Order must have at least one item');
      }

      if (!orderData.shippingAddress) {
        throw new ValidationError('Shipping address is required');
      }

      if (!orderData.paymentMethod) {
        throw new ValidationError('Payment method is required');
      }

      // Validate each item
      orderData.items.forEach((item, index) => {
        if (!item.productId || !item.name || item.price == null || item.quantity == null) {
          throw new ValidationError(`Invalid item at position ${index + 1}`);
        }

        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new ValidationError(`Invalid quantity for item ${item.name}`);
        }

        // NOTE: price comes from the client; it must come from a product catalog server-side
        if (item.price <= 0) {
          throw new ValidationError(`Invalid price for item ${item.name}`);
        }
      });
    },

    calculateOrderTotals(items, { shipping = 0, discount = 0 } = {}) {
      const subtotal = items.reduce((sum, item) => {
        return sum + (item.price * item.quantity);
      }, 0);

      if (!(shipping >= 0) || !(discount >= 0)) {
        throw new ValidationError('Shipping and discount must be non-negative numbers');
      }

      if (discount > subtotal) {
        throw new ValidationError('Discount cannot exceed the order subtotal');
      }

      const taxRate = 0.1; // 10% tax
      const tax = subtotal * taxRate;

      const total = subtotal + tax + shipping - discount;

      return {
        subtotal: subtotal.toFixed(2),
        tax: tax.toFixed(2),
        shipping: Number(shipping).toFixed(2),
        discount: Number(discount).toFixed(2),
        total: total.toFixed(2)
      };
    },

    validateStatusTransition(currentStatus, newStatus) {
      const validTransitions = {
        'pending': ['confirmed', 'cancelled'],
        'confirmed': ['processing', 'cancelled'],
        'processing': ['shipped', 'cancelled'],
        'shipped': ['delivered', 'returned'],
        'delivered': ['returned'],
        'cancelled': [],
        'returned': ['refunded'],
        'refunded': []
      };

      const allowedTransitions = validTransitions[currentStatus] || [];
      if (!allowedTransitions.includes(newStatus)) {
        throw new ConflictError(`Invalid status transition from ${currentStatus} to ${newStatus}`);
      }
    },

    async handleStatusChange(order, newStatus) {
      switch (newStatus) {
        case 'confirmed':
          // Start order processing
          await publishToRabbit('events', 'order.start-processing', {
            orderId: order.id
          });
          break;

        case 'shipped':
          // Update inventory, notify warehouse
          await publishToRabbit('events', 'order.update-inventory', {
            orderId: order.id,
            items: order.items
          });
          break;

        case 'delivered':
          // Request feedback, update customer metrics
          await publishToRabbit('events', 'order.request-feedback', {
            orderId: order.id,
            userId: order.userId
          });
          break;

        case 'cancelled':
        case 'returned':
          // Restore inventory
          await publishToRabbit('events', 'order.restore-inventory', {
            orderId: order.id,
            items: order.items
          });
          break;
      }
    },

    async cleanupExpiredOrders() {
      const results = await orderRepository.cancelExpiredOrders();
      logger.info(`Cleaned up ${results.length} expired orders`);
      return results;
    }
  };
};

module.exports = { createOrderService };