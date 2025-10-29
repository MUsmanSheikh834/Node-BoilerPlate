const { v4: uuidv4 } = require('uuid');
const { transaction } = require('../config/database.config');
const { publishToRabbit} = require('../config/queue.config');
const { logger } = require('../utils/logger');

const createOrderService = ({ orderRepository, userRepository, paymentStrategy, notificationStrategy }) => {
  return {
    async createOrder(userId, orderData) {
      try {
        // Validate user
        const user = await userRepository.findById(userId);
        if (!user) {
          throw new Error('User not found');
        }

        // Validate order data
        this.validateOrderData(orderData);

        // Calculate totals
        const calculatedTotals = this.calculateOrderTotals(orderData.items);

        // Create order with transaction
        const order = await transaction(async (t) => {
          const newOrder = await orderRepository.create({
            userId,
            orderNumber: uuidv4(),
            items: orderData.items,
            subtotal: calculatedTotals.subtotal,
            tax: calculatedTotals.tax,
            shipping: orderData.shipping || 0,
            discount: orderData.discount || 0,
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

        // await publishToKafka('order-events', {
        //   type: 'ORDER_CREATED',
        //   orderId: order.id,
        //   userId: order.userId,
        //   total: order.total,
        //   timestamp: new Date()
        // });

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
        throw new Error('Order not found');
      }

      // Check ownership if userId provided
      if (userId && order.userId !== userId) {
        throw new Error('Unauthorized access to order');
      }

      return order;
    },

    async getOrderByNumber(orderNumber) {
      const order = await orderRepository.findByOrderNumber(orderNumber);
      if (!order) {
        throw new Error('Order not found');
      }
      return order;
    },

    async getUserOrders(userId, options = {}) {
      const user = await userRepository.findById(userId);
      if (!user) {
        throw new Error('User not found');
      }

      return orderRepository.findUserOrders(userId, options);
    },

    async updateOrderStatus(orderId, status, metadata = {}) {
      try {
        const order = await orderRepository.findById(orderId);
        if (!order) {
          throw new Error('Order not found');
        }

        // Validate status transition
        this.validateStatusTransition(order.status, status);

        const updatedOrder = await orderRepository.updateOrderStatus(orderId, status, metadata);

        // Publish status update event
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

    async processPayment(orderId, paymentData) {
      try {
        const order = await orderRepository.findById(orderId);
        if (!order) {
          throw new Error('Order not found');
        }

        if (order.paymentStatus === 'paid') {
          throw new Error('Order already paid');
        }

        // Process payment using strategy
        const paymentResult = await paymentStrategy.execute(order.paymentMethod, {
          order,
          paymentData
        });

        if (paymentResult.success) {
          // Update order
          await orderRepository.update(orderId, {
            paymentStatus: 'paid',
            status: 'confirmed',
            metadata: {
              ...order.metadata,
              paymentId: paymentResult.transactionId,
              paidAt: new Date()
            }
          });

          // Publish payment success event
          await publishToRabbit('events', 'order.payment-received', {
            orderId: order.id,
            transactionId: paymentResult.transactionId,
            timestamp: new Date()
          });

          logger.info(`Payment processed for order: ${orderId}`);
        } else {
          // Update payment status to failed
          await orderRepository.update(orderId, {
            paymentStatus: 'failed',
            metadata: {
              ...order.metadata,
              paymentError: paymentResult.error
            }
          });

          throw new Error(`Payment failed: ${paymentResult.error}`);
        }

        return paymentResult;

      } catch (error) {
        logger.error('Error processing payment:', error);
        throw error;
      }
    },

    async cancelOrder(orderId, userId, reason) {
      try {
        const order = await orderRepository.findById(orderId);
        if (!order) {
          throw new Error('Order not found');
        }

        // Check ownership
        if (order.userId !== userId) {
          throw new Error('Unauthorized to cancel this order');
        }

        // Check if order can be cancelled
        if (!order.canBeCancelled()) {
          throw new Error('Order cannot be cancelled in current status');
        }

        const updatedOrder = await orderRepository.updateOrderStatus(orderId, 'cancelled', {
          cancelledBy: userId,
          cancellationReason: reason
        });

        // Process refund if payment was made
        if (order.paymentStatus === 'paid') {
          await this.processRefund(orderId, 'Order cancelled by user');
        }

        // Publish cancellation event
        await publishToRabbit('events', 'order.cancelled', {
          orderId: order.id,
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

    async processRefund(orderId, reason) {
      try {
        const order = await orderRepository.findById(orderId);
        if (!order) {
          throw new Error('Order not found');
        }

        if (!order.canBeRefunded()) {
          throw new Error('Order cannot be refunded');
        }

        // Process refund using payment strategy
        const refundResult = await paymentStrategy.execute(`${order.paymentMethod}-refund`, {
          order,
          reason
        });

        if (refundResult.success) {
          await orderRepository.update(orderId, {
            paymentStatus: 'refunded',
            status: 'refunded',
            metadata: {
              ...order.metadata,
              refundId: refundResult.refundId,
              refundedAt: new Date(),
              refundReason: reason
            }
          });

          // Publish refund event
          await publishToRabbit('events', 'order.refunded', {
            orderId: order.id,
            refundId: refundResult.refundId,
            amount: order.total,
            timestamp: new Date()
          });

          logger.info(`Refund processed for order: ${orderId}`);
        }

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
          throw new Error('Order not found');
        }

        if (order.status !== 'processing') {
          throw new Error('Order must be in processing status to ship');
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
          throw new Error('Order not found');
        }

        if (order.status !== 'shipped') {
          throw new Error('Order must be shipped before marking as delivered');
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
        throw new Error('Order must have at least one item');
      }

      if (!orderData.shippingAddress) {
        throw new Error('Shipping address is required');
      }

      if (!orderData.paymentMethod) {
        throw new Error('Payment method is required');
      }

      // Validate each item
      orderData.items.forEach((item, index) => {
        if (!item.productId || !item.name || !item.price || !item.quantity) {
          throw new Error(`Invalid item at position ${index + 1}`);
        }

        if (item.quantity <= 0) {
          throw new Error(`Invalid quantity for item ${item.name}`);
        }

        if (item.price < 0) {
          throw new Error(`Invalid price for item ${item.name}`);
        }
      });
    },

    calculateOrderTotals(items) {
      const subtotal = items.reduce((sum, item) => {
        return sum + (item.price * item.quantity);
      }, 0);

      const taxRate = 0.1; // 10% tax
      const tax = subtotal * taxRate;

      const total = subtotal + tax;

      return {
        subtotal: subtotal.toFixed(2),
        tax: tax.toFixed(2),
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
        throw new Error(`Invalid status transition from ${currentStatus} to ${newStatus}`);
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