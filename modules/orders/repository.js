// const { Order } = require('../models');
const { createBaseRepository } = require('../../core/db/base-repository');
const { cache } = require('../../core/config/cache');
const { logger } = require('../../core/logger/logger');
const { NotFoundError } = require('../../core/errors/errors');

const createOrderRepository = ({ models }) => {
  const Order = models.Order
  const baseRepository = createBaseRepository(Order);

  return {
    ...baseRepository,

    async findByOrderNumber(orderNumber) {
      const cacheKey = `order:number:${orderNumber}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug({ orderNumber }, 'Cache hit for order number');
        return cached;
      }

      const order = await Order.findByOrderNumber(orderNumber);

      if (order) {
        await cache.set(cacheKey, order.toJSON(), 3600);
      }

      return order;
    },

    async findByTrackingNumber(trackingNumber) {
      return baseRepository.findOne({ trackingNumber });
    },

    async update(id, data, options = {}) {
      const order = await baseRepository.update(id, data, options);

      // The order-number cache entry would otherwise serve stale status/payment data
      await cache.delete(`order:number:${order.orderNumber}`);

      return order;
    },

    async findUserOrders(userId, options = {}) {
      const { page = 1, limit = 20, status, sortBy = 'createdAt', sortOrder = 'DESC' } = options;
      const offset = (page - 1) * limit;

      const conditions = { userId };
      if (status) {
        conditions.status = status;
      }

      return baseRepository.findAndCountAll(conditions, {
        limit,
        offset,
        order: [[sortBy, sortOrder]],
        include: options.include
      });
    },

    async findPendingOrders(options = {}) {
      return baseRepository.findAll({ status: 'pending' }, options);
    },

    async findOrdersToShip(options = {}) {
      return baseRepository.findAll({
        status: 'confirmed',
        paymentStatus: 'paid'
      }, options);
    },

    async updateOrderStatus(orderId, status, metadata = {}, options = {}) {
      // options.transaction/lock are forwarded so the read and write share the caller's transaction
      const order = await baseRepository.findById(orderId, {
        transaction: options.transaction,
        lock: options.lock
      });

      if (!order) {
        throw new NotFoundError('Order not found');
      }

      const result = await order.updateStatus(status, metadata, { transaction: options.transaction });

      // Invalidate cache
      await cache.delete(`order:${orderId}`);
      await cache.delete(`order:number:${order.orderNumber}`);

      return result;
    },

    async getOrderStatistics(startDate, endDate) {
      const cacheKey = `order:stats:${startDate}:${endDate}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        return cached;
      }

      const stats = await Order.getStatistics(startDate, endDate);

      // Cache for 1 hour
      await cache.set(cacheKey, stats, 3600);

      return stats;
    },

    async getDailyRevenue(days = 30) {
      const { Op } = require('sequelize');
      const { masterDb } = require('../../core/config/database');

      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const revenue = await Order.findAll({
        attributes: [
          [masterDb.fn('DATE', masterDb.col('createdAt')), 'date'],
          [masterDb.fn('SUM', masterDb.col('total')), 'revenue'],
          [masterDb.fn('COUNT', masterDb.col('id')), 'orders']
        ],
        where: {
          createdAt: {
            [Op.gte]: startDate
          },
          paymentStatus: 'paid'
        },
        group: [masterDb.fn('DATE', masterDb.col('createdAt'))],
        order: [[masterDb.fn('DATE', masterDb.col('createdAt')), 'ASC']]
      });

      return revenue;
    },

    async getTopProducts(limit = 10) {
      // LEGACY: unused (masterDb is not referenced in this scope)
      // const { masterDb } = require('../../core/config/database');

      // items is a JSON array of {productId, name, quantity, ...}; expand it per line item and aggregate per product
      const query = `
        SELECT
          item->>'productId' AS "productId",
          MAX(item->>'name') AS "productName",
          SUM((item->>'quantity')::int) AS "totalQuantity",
          COUNT(DISTINCT o.id) AS "orderCount"
        FROM orders o,
          jsonb_array_elements(o.items::jsonb) AS item
        WHERE o.status IN ('delivered', 'shipped')
          AND o."deletedAt" IS NULL
        GROUP BY item->>'productId'
        ORDER BY "totalQuantity" DESC
        LIMIT :limit
      `;

      const results = await baseRepository.executeQuery(query, {
        replacements: { limit },
        type: 'SELECT'
      });

      return results;
    },

    async cancelExpiredOrders() {
      const { Op } = require('sequelize');

      const expiredDate = new Date();
      expiredDate.setHours(expiredDate.getHours() - 24); // 24 hours

      const expiredOrders = await baseRepository.findAll({
        status: 'pending',
        createdAt: {
          [Op.lt]: expiredDate
        }
      }, { skipCache: true }); // Op.* keys are not part of the JSON cache key

      const results = [];
      for (const order of expiredOrders) {
        const result = await this.updateOrderStatus(order.id, 'cancelled', {
          reason: 'Expired - No payment received'
        });
        results.push(result);
      }

      return results;
    }
  };
};

module.exports = { createOrderRepository };