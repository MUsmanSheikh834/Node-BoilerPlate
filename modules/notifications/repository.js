const { Op } = require('sequelize');

// Data access for the notification module. Reads go to the master models on purpose: inbox, unread counts and
// delivery claims must see their own writes (no cache, no replica lag).
const createNotificationRepository = ({ models }) => {
  const { Notification, NotificationDelivery, NotificationPreference, NotificationDevice, User } = models;

  return {
    async createNotifications(rows, options = {}) {
      return Notification.bulkCreate(rows, { returning: true, ...options });
    },

    // Notifications and their deliveries are written together or not at all
    async createBatch(notificationRows, deliveryRows) {
      return Notification.sequelize.transaction(async (transaction) => {
        const notifications = await Notification.bulkCreate(notificationRows, { returning: true, transaction });
        const deliveries = deliveryRows.length
          ? await NotificationDelivery.bulkCreate(deliveryRows, { returning: true, transaction })
          : [];
        return {
          notifications: notifications.map((n) => n.get({ plain: true })),
          deliveries: deliveries.map((d) => d.get({ plain: true }))
        };
      });
    },

    async createDeliveries(rows, options = {}) {
      if (!rows.length) return [];
      return NotificationDelivery.bulkCreate(rows, { returning: true, ignoreDuplicates: true, ...options });
    },

    async findUsers(ids) {
      if (!ids.length) return [];
      return User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'email', 'phone', 'firstName', 'lastName', 'status'], raw: true });
    },

    async deviceTokens(userIds) {
      if (!userIds.length) return {};
      const rows = await NotificationDevice.findAll({ where: { userId: { [Op.in]: userIds } }, attributes: ['userId', 'token'], raw: true });
      return rows.reduce((acc, r) => { (acc[r.userId] ||= []).push(r.token); return acc; }, {});
    },

    // Like deviceTokens, but keeps the platform ('web', 'android', 'ios', ...) so push can format per platform
    async devices(userIds) {
      if (!userIds.length) return {};
      const rows = await NotificationDevice.findAll({ where: { userId: { [Op.in]: userIds } }, attributes: ['userId', 'token', 'platform'], raw: true });
      return rows.reduce((acc, r) => { (acc[r.userId] ||= []).push({ token: r.token, platform: r.platform || null }); return acc; }, {});
    },

    async addDevice(userId, token, platform = null) {
      const existing = await NotificationDevice.findOne({ where: { token } });
      if (existing) return existing.update({ userId, platform });
      return NotificationDevice.create({ userId, token, platform });
    },

    async removeDevice(userId, token) {
      return NotificationDevice.destroy({ where: { userId, token } });
    },

    async removeTokens(tokens) {
      if (tokens.length) await NotificationDevice.destroy({ where: { token: { [Op.in]: tokens } } });
    },

    async preferencesFor(userIds) {
      if (!userIds.length) return {};
      const rows = await NotificationPreference.findAll({ where: { userId: { [Op.in]: userIds } }, raw: true });
      return rows.reduce((acc, r) => { (acc[r.userId] ||= []).push(r); return acc; }, {});
    },

    async upsertPreferences(userId, items) {
      for (const item of items) {
        const where = { userId, type: item.type ?? '*', channel: item.channel ?? '*' };
        const values = {};
        for (const key of ['enabled', 'quietStart', 'quietEnd', 'timezone']) if (item[key] !== undefined) values[key] = item[key];
        const [row, created] = await NotificationPreference.findOrCreate({ where, defaults: { ...where, ...values } });
        if (!created) await row.update(values);
      }
      return this.preferencesFor([userId]).then((all) => all[userId] || []);
    },

    async list(userId, { page = 1, limit = 20, unread = false } = {}) {
      const where = { userId, ...(unread ? { readAt: null } : {}) };
      const { rows, count } = await Notification.findAndCountAll({
        where, order: [['createdAt', 'DESC'], ['id', 'DESC']], limit, offset: (page - 1) * limit
      });
      return { rows, count };
    },

    async unreadCount(userId) {
      return Notification.count({ where: { userId, readAt: null } });
    },

    async findById(id) {
      return Notification.findByPk(id);
    },

    async markRead(id, userId) {
      const [count] = await Notification.update({ readAt: new Date() }, { where: { id, userId, readAt: null } });
      return count;
    },

    async markAllRead(userId) {
      const [count] = await Notification.update({ readAt: new Date() }, { where: { userId, readAt: null } });
      return count;
    },

    // ---- deliveries ----
    async findDelivery(id) {
      const row = await NotificationDelivery.findByPk(id, { include: [{ model: Notification, as: 'notification' }] });
      return row && row.get({ plain: true });
    },

    // Atomically leases a due pending delivery so the queue consumer and the retry worker never send it twice
    async claimDelivery(id, now, leaseMs) {
      const [count] = await NotificationDelivery.update(
        { nextAttemptAt: new Date(now.getTime() + leaseMs) },
        { where: { id, status: 'pending', [Op.or]: [{ nextAttemptAt: null }, { nextAttemptAt: { [Op.lte]: now } }] } }
      );
      return count === 1;
    },

    async updateDelivery(id, values) {
      await NotificationDelivery.update(values, { where: { id } });
    },

    async dueDeliveries(now, limit = 100) {
      return NotificationDelivery.findAll({
        where: { status: 'pending', nextAttemptAt: { [Op.lte]: now } }, order: [['nextAttemptAt', 'ASC']], limit, raw: true
      });
    },

    async deliveryChannels(notificationId) {
      const rows = await NotificationDelivery.findAll({ where: { notificationId }, attributes: ['channel'], raw: true });
      return rows.map((r) => r.channel);
    },

    async deliveriesFor(notificationIds) {
      if (!notificationIds.length) return [];
      return NotificationDelivery.findAll({ where: { notificationId: { [Op.in]: notificationIds } }, raw: true });
    },

    // Unread notifications of `type` between from..to that have no delivery on `channel` yet
    async unreadWithoutChannel({ type, channel, from, to, limit = 200 }) {
      const rows = await Notification.findAll({
        where: { type, readAt: null, createdAt: { [Op.gte]: from, [Op.lte]: to } },
        include: [{ model: NotificationDelivery, as: 'deliveries', attributes: ['channel'], required: false }],
        order: [['createdAt', 'ASC']], limit
      });
      return rows.filter((n) => !n.deliveries.some((d) => d.channel === channel));
    },

    async stats({ tenantId, userId, since } = {}) {
      const where = {};
      if (since) where.createdAt = { [Op.gte]: since };
      const notificationWhere = { ...(tenantId ? { tenantId } : {}), ...(userId ? { userId } : {}) };
      const rows = await NotificationDelivery.findAll({
        attributes: ['channel', 'status', [NotificationDelivery.sequelize.fn('COUNT', NotificationDelivery.sequelize.col('NotificationDelivery.id')), 'count']],
        include: [{ model: Notification, as: 'notification', attributes: [], required: true, where: notificationWhere }],
        where, group: ['NotificationDelivery.channel', 'NotificationDelivery.status'], raw: true
      });
      const total = await Notification.count({ where: { ...notificationWhere, ...where } });
      const read = await Notification.count({ where: { ...notificationWhere, ...where, readAt: { [Op.ne]: null } } });
      return { rows, total, read };
    }
  };
};

module.exports = { createNotificationRepository };
