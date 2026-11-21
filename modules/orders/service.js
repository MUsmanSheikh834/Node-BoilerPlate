const { v4: uuidv4 } = require('uuid');
const { transaction: defaultTransaction } = require('../../core/config/database');
const queue = require('../../core/config/queue');
const { logger } = require('../../core/logger/logger');
const { AppError, ValidationError, NotFoundError, ConflictError } = require('../../core/errors/errors');
const { events: defaultEvents } = require('../../core/events/events');

// Statuses before shipping: only these orders still hold stock that can go back on the shelf
const RESTOCK_STATUSES = ['pending', 'confirmed', 'processing'];

// `transaction` is injectable so the service can be unit tested without a database
// LEGACY: const createOrderService = ({ orderRepository, userRepository, productRepository, paymentStrategy, notificationStrategy, transaction = defaultTransaction, publishToRabbit = queue.publishToRabbit, publishToKafka = queue.publishToKafka }) => {
// Phase 4a: notifications are decoupled through events (the notifications module subscribes); `events` is the in-process bus
const createOrderService = ({ orderRepository, userRepository, productRepository, paymentStrategy, events = defaultEvents, transaction = defaultTransaction, publishToRabbit = queue.publishToRabbit, publishToKafka = queue.publishToKafka }) => {
  // Post-commit side effects (events, notifications) must never turn a committed change into an error response
  const bestEffort = async (label, fn) => {
    try {
      return await fn();
    } catch (error) {
      logger.error({ err: error }, `Post-commit step failed: ${label}`);
      return undefined;
    }
  };

  // LEGACY (phase 4a: replaced by events.emitAfterCommit + the notifications module's subscribe mapping):
  // // Notify the order owner through the same strategy as the existing sends (best effort, call after commit)
  // const notifyOwner = (type, order, extra = {}) => bestEffort(`${type} notification`, async () => {
  //   const user = await userRepository.findById(order.userId);
  //   await notificationStrategy.execute(type, { user, order, ...extra });
  // });

  // Plain-data payload for the order.* events (ids and scalars, never model instances)
  const orderEvent = (order, extra = {}) => ({
    orderId: order.id,
    orderNumber: order.orderNumber,
    userId: order.userId,
    total: order.total,
    ...extra
  });

  return {
    async createOrder(userId, orderData) {
      // Validate user
      const user = await userRepository.findById(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      // Validate order data
      this.validateOrderData(orderData);

      // LEGACY (replaced by the catalog-priced block below; totals used client item prices):
      // LEGACY: // Calculate totals
      // LEGACY: const calculatedTotals = this.calculateOrderTotals(orderData.items, {
      // LEGACY:   shipping: orderData.shipping,
      // LEGACY:   discount: orderData.discount
      // LEGACY: });

      // LEGACY: // Create order with transaction
      // LEGACY: const order = await transaction(async (t) => {
      // LEGACY:   const newOrder = await orderRepository.create({
      // LEGACY:     userId,
      // LEGACY:     orderNumber: uuidv4(),
      // LEGACY:     items: orderData.items,
      // LEGACY:     subtotal: calculatedTotals.subtotal,
      // LEGACY:     tax: calculatedTotals.tax,
      // LEGACY:     shipping: calculatedTotals.shipping,
      // LEGACY:     discount: calculatedTotals.discount,
      // LEGACY:     total: calculatedTotals.total,
      // LEGACY:     shippingAddress: orderData.shippingAddress,
      // LEGACY:     billingAddress: orderData.billingAddress || orderData.shippingAddress,
      // LEGACY:     paymentMethod: orderData.paymentMethod,
      // LEGACY:     notes: orderData.notes
      // LEGACY:   }, { transaction: t });

      // LEGACY:   return newOrder;
      // LEGACY: });

      // Create order with transaction: prices/names come from the product catalog (never the client),
      // stock is decremented in the same transaction
      const order = await transaction(async (t) => {
        const items = await this.resolveItems(orderData.items, t);

        const calculatedTotals = this.calculateOrderTotals(items, {
          shipping: orderData.shipping,
          discount: orderData.discount
        });

        const newOrder = await orderRepository.create({
          userId,
          orderNumber: uuidv4(),
          items,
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

        // Phase 4a: the notifications module sends the confirmation (after commit, best effort)
        events.emitAfterCommit(t, 'order.created', orderEvent(newOrder));

        return newOrder;
      });

      // Publish order created event
      await bestEffort('order.created rabbit', () => publishToRabbit('events', 'order.created', {
        orderId: order.id,
        userId: order.userId,
        total: order.total,
        timestamp: new Date()
      }));

      await bestEffort('ORDER_CREATED kafka', () => publishToKafka('order-events', {
        type: 'ORDER_CREATED',
        orderId: order.id,
        userId: order.userId,
        total: order.total,
        timestamp: new Date()
      }));

      // LEGACY (phase 4a: now the order.created event above):
      // await bestEffort('order-confirmation notification', () => notificationStrategy.execute('order-confirmation', {
      //   user,
      //   order
      // }));

      logger.info({ orderId: order.id }, 'Order created successfully');
      return order;
    },

    async getOrderById(orderId) {
      // skipCache: cached rows are plain JSON without the joined user
      const order = await orderRepository.findById(orderId, {
        include: [{ association: 'user', attributes: ['id', 'email', 'firstName', 'lastName'] }],
        skipCache: true
      });

      if (!order) {
      // LEGACY (old code): Check ownership if userId provided
        throw new NotFoundError('Order not found');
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
      // Row lock so concurrent status changes are serialized and validated against the current status
      const { order, updatedOrder } = await transaction(async (t) => {
        const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!order) {
          throw new NotFoundError('Order not found');
        }

        // Validate status transition
        this.validateStatusTransition(order.status, status);

        // A paid order that is cancelled/refunded must really be refunded, not just relabelled
        if ((status === 'cancelled' || status === 'refunded') && order.canBeRefunded()) {
          const refunded = await this.refundInTransaction(order, metadata?.reason || `Order ${status} by admin`, t, status, metadata || {});
          return { order, updatedOrder: refunded.updatedOrder };
        }

        if (status === 'cancelled') await this.restoreStock(order, t);

        // LEGACY (old code): Publish status update event
        const updatedOrder = await orderRepository.updateOrderStatus(orderId, status, metadata, {
          transaction: t,
          lock: t.LOCK.UPDATE
        });
        return { order, updatedOrder };
      });

      // Publish status update event (after commit)
      await bestEffort(`order.${status} event`, () => publishToRabbit('events', `order.${status}`, {
        orderId: order.id,
        previousStatus: order.status,
        newStatus: status,
        timestamp: new Date()
      }));

      // Handle status-specific actions
      await bestEffort(`status change ${status}`, () => this.handleStatusChange(updatedOrder, status));

      logger.info({ orderId, status }, 'Order status updated');
      return updatedOrder;
    },

    async processPayment(orderId, paymentData) {
      // Lock the order row so two concurrent requests can't both pay it
      const { order, paymentResult } = await transaction(async (t) => {
        const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!order) {
          throw new NotFoundError('Order not found');
        }

        // The payload must be for the method the order was placed with
        if (paymentData?.paymentMethod && order.paymentMethod && paymentData.paymentMethod !== order.paymentMethod) {
          throw new ValidationError(`Order must be paid with ${order.paymentMethod}`);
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
          // Update order
          await orderRepository.update(orderId, {
            paymentStatus: 'paid',
            status: 'confirmed',
            processedAt: new Date(),
            metadata: {
              ...order.metadata,
              paymentId: paymentResult.transactionId,
              paidAt: new Date()
            }
          // LEGACY (old code): Publish payment success event
          }, { transaction: t });
          // Phase 4a: payment-confirmed notification goes through the event bus (only on success, after commit)
          events.emitAfterCommit(t, 'order.paid', orderEvent(order, { transactionId: paymentResult.transactionId }));
        } else {
          // Update payment status to failed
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
      await bestEffort('order.payment-received event', () => publishToRabbit('events', 'order.payment-received', {
        orderId: order.id,
        transactionId: paymentResult.transactionId,
        timestamp: new Date()
      }));

      // order.userId is the owner; the paid state is the order as locked plus the update above
      // LEGACY (phase 4a: now the order.paid event): await notifyOwner('payment-confirmed', order, { transactionId: paymentResult.transactionId });

      logger.info({ orderId }, 'Payment processed for order');
      return paymentResult;
    },

    async cancelOrder(orderId, userId, reason) {
      const { updatedOrder } = await transaction(async (t) => {
        const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!order) {
        // LEGACY (old code): Check ownership
          throw new NotFoundError('Order not found');
        }

        // Check if order can be cancelled
        if (!order.canBeCancelled()) {
          throw new ConflictError('Order cannot be cancelled in current status');
        }

        // Decide refund eligibility from the payment status BEFORE the status changes
        if (order.canBeRefunded()) {
          // LEGACY: return this.refundInTransaction(order, 'Order cancelled by user', t, 'cancelled', { cancelledBy: userId, cancellationReason: reason });
          const refunded = await this.refundInTransaction(order, 'Order cancelled by user', t, 'cancelled', {
            cancelledBy: userId,
            cancellationReason: reason
          });
          events.emitAfterCommit(t, 'order.cancelled', orderEvent(refunded.updatedOrder, { reason }));
          return refunded;
        }

        await this.restoreStock(order, t);
        const updatedOrder = await orderRepository.updateOrderStatus(orderId, 'cancelled', {
          cancelledBy: userId,
          cancellationReason: reason
        }, { transaction: t, lock: t.LOCK.UPDATE });
        // Phase 4a: order-cancelled notification goes through the event bus (after commit, best effort)
        events.emitAfterCommit(t, 'order.cancelled', orderEvent(updatedOrder, { reason }));
        return { updatedOrder };
      });

        // LEGACY (old code): Process refund if payment was made
      // Publish cancellation event (after commit)
      await bestEffort('order.cancelled event', () => publishToRabbit('events', 'order.cancelled', {
        orderId,
        userId,
        reason,
        timestamp: new Date()
      }));

      // LEGACY (phase 4a: now the order.cancelled event): await notifyOwner('order-cancelled', updatedOrder, { reason });

      logger.info({ orderId }, 'Order cancelled');
      return updatedOrder;
    },

    // Must run inside a transaction on an already locked order; refund + status/paymentStatus change are atomic
    async refundInTransaction(order, reason, t, newStatus, extraMetadata = {}) {
      const refundResult = await paymentStrategy.refund(order.paymentMethod, { order, reason });

      if (!refundResult.success) {
        throw new AppError(`Refund failed: ${refundResult.error}`, 502, 'REFUND_FAILED');
      }

      await this.restoreStock(order, t);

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

        // LEGACY (old code): Publish cancellation event
      return { updatedOrder, refundResult };
    },

    async processRefund(orderId, reason) {
      const { order, refundResult } = await transaction(async (t) => {
        const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!order) {
          throw new NotFoundError('Order not found');
        }

        if (!order.canBeRefunded()) {
          throw new ConflictError('Order cannot be refunded');
        }

        // Process refund using payment strategy
        const { refundResult } = await this.refundInTransaction(order, reason, t, 'refunded');
        // Phase 4a: order-refunded notification goes through the event bus (after commit, best effort)
        events.emitAfterCommit(t, 'order.refunded', orderEvent(order, { reason, refundId: refundResult.refundId }));
        return { order, refundResult };
      });

      // Publish refund event (after commit)
      await bestEffort('order.refunded event', () => publishToRabbit('events', 'order.refunded', {
        orderId: order.id,
        refundId: refundResult.refundId,
        amount: order.total,
        timestamp: new Date()
      }));

          // LEGACY (old code): Publish refund event
      // LEGACY (phase 4a: now the order.refunded event): await notifyOwner('order-refunded', order, { reason, refundId: refundResult.refundId });

      logger.info({ orderId }, 'Refund processed for order');
      return refundResult;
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
      const updatedOrder = await transaction(async (t) => {
        const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!order) {
          throw new NotFoundError('Order not found');
        }

        if (order.status !== 'processing') {
          throw new ConflictError('Order must be in processing status to ship');
        }

        // LEGACY: return orderRepository.update(orderId, { status: 'shipped', ... }, { transaction: t });
        const shipped = await orderRepository.update(orderId, {
          status: 'shipped',
          trackingNumber,
          shippedAt: new Date(),
          metadata: {
            ...order.metadata,
            carrier
          }
        }, { transaction: t });
        // Phase 4a: order-shipped notification goes through the event bus (after commit, best effort)
        events.emitAfterCommit(t, 'order.shipped', orderEvent(shipped, { trackingNumber, carrier }));
        return shipped;
      });

        // Send shipping notification
      // Send shipping notification (after commit, best effort)
      // LEGACY (phase 4a: now the order.shipped event emitted in the transaction above):
      // await bestEffort('order-shipped notification', async () => {
      //   const user = await userRepository.findById(updatedOrder.userId);
      //   await notificationStrategy.execute('order-shipped', {
      //     user,
      //     order: updatedOrder,
      //     trackingNumber,
      //     carrier
      //   });
      // });

      // Publish shipping event
      await bestEffort('order.shipped event', () => publishToRabbit('events', 'order.shipped', {
        orderId: updatedOrder.id,
        trackingNumber,
        carrier,
        timestamp: new Date()
      }));

      logger.info({ orderId }, 'Order shipped');
      return updatedOrder;
    },

    async markAsDelivered(orderId) {
      const updatedOrder = await transaction(async (t) => {
        const order = await orderRepository.findById(orderId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!order) {
          throw new NotFoundError('Order not found');
        }

        if (order.status !== 'shipped') {
          throw new ConflictError('Order must be shipped before marking as delivered');
        }

        // updateStatus also stamps deliveredAt
        // LEGACY: return orderRepository.updateOrderStatus(orderId, 'delivered', { deliveredAt: new Date() }, { transaction: t, lock: t.LOCK.UPDATE });
        const delivered = await orderRepository.updateOrderStatus(orderId, 'delivered', {
          deliveredAt: new Date()
        }, { transaction: t, lock: t.LOCK.UPDATE });
        // Phase 4a: order-delivered notification goes through the event bus (after commit, best effort)
        events.emitAfterCommit(t, 'order.delivered', orderEvent(delivered));
        return delivered;
      });

        // Send delivery confirmation
      // Send delivery confirmation (after commit, best effort)
      // LEGACY (phase 4a: now the order.delivered event emitted in the transaction above):
      // await bestEffort('order-delivered notification', async () => {
      //   const user = await userRepository.findById(updatedOrder.userId);
      //   await notificationStrategy.execute('order-delivered', {
      //     user,
      //     order: updatedOrder
      //   });
      // });

      await bestEffort('order.delivered event', () => this.handleStatusChange(updatedOrder, 'delivered'));

      logger.info({ orderId }, 'Order delivered');
      return updatedOrder;
    },

    // Real tracking info from the stored order record; carrier events are only available if a provider integration stores them
    async getOrderTracking(trackingNumber) {
      const order = await orderRepository.findByTrackingNumber(trackingNumber);
      if (!order) {
        throw new NotFoundError('No order found for this tracking number');
      }
      return order;
    },

    // Looks up each item's product (row-locked), rejects unknown/inactive ones, uses DB price and name,
    // and decrements tracked stock (ConflictError when insufficient). Must run inside the order transaction.
    async resolveItems(items, t) {
      const lock = t?.LOCK?.UPDATE || 'UPDATE';
      const resolved = [];
      for (const item of items) {
        const product = await productRepository.findById(item.productId, { transaction: t, lock });
        if (!product || !product.active) {
          throw new ValidationError(`Product ${item.productId} is unknown or not available`);
        }

        if (product.stock !== null && product.stock !== undefined) {
          if (product.stock < item.quantity) {
            throw new ConflictError(`Insufficient stock for product ${item.productId}`);
          }
          await productRepository.update(product.id, { stock: product.stock - item.quantity }, { transaction: t, lock });
        }

        // DECIMAL(10,2) comes back from Postgres as a string
        resolved.push({ productId: item.productId, name: product.name, price: Number(product.price), quantity: item.quantity });
      }
      return resolved;
    },

    // Puts stock back for an order that is cancelled or refunded before it shipped (pending/confirmed/processing).
    // The status guard also prevents a second restock: once cancelled/refunded the order is never in these statuses again.
    // Shipped, delivered and returned orders are skipped (the goods left). Must run inside the order transaction
    // on the locked order, BEFORE its status changes. Untracked products (stock null) are untouched; a missing or
    // inactive product is skipped with a warning and never fails the cancel/refund.
    async restoreStock(order, t) {
      if (!RESTOCK_STATUSES.includes(order.status)) return;
      const lock = t?.LOCK?.UPDATE || 'UPDATE';
      for (const item of order.items || []) {
        const product = await productRepository.findById(item.productId, { transaction: t, lock });
        if (!product || !product.active) {
          logger.warn({ productId: item.productId, orderId: order.id }, 'Stock not restored: product missing or inactive');
          continue;
        }
        if (product.stock !== null && product.stock !== undefined) {
          await productRepository.update(product.id, { stock: product.stock + item.quantity }, { transaction: t, lock });
        }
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
        // LEGACY: if (!item.productId || !item.name || item.price == null || item.quantity == null) {
        // name and price are resolved server-side from the product catalog now
        if (!item.productId || item.quantity == null) {
          throw new ValidationError(`Invalid item at position ${index + 1}`);
        }

        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
          // LEGACY: throw new ValidationError(`Invalid quantity for item ${item.name}`);
          throw new ValidationError(`Invalid quantity for item ${item.name || item.productId}`);
        }

        // LEGACY: NOTE: price comes from the client; it must come from a product catalog server-side (if (item.price <= 0))
        // The client price is now ignored (replaced by the catalog price); it is now ignored and replaced by the catalog price, only sanity-checked when sent
        if (item.price != null && item.price <= 0) {
          // LEGACY: throw new ValidationError(`Invalid price for item ${item.name}`);
          throw new ValidationError(`Invalid price for item ${item.name || item.productId}`);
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