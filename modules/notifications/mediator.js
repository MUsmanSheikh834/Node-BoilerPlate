// @ts-check
/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').Envelope} Envelope */
const { ForbiddenError, UnauthorizedError } = require('../../core/errors/errors');

const isAdmin = (actor) => actor?.role === 'admin';
const PERIOD_MS = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 };

// Use cases for the notification inbox. Owner-only: a user reads and changes only their own notifications.
/** @param {{ notificationService: any, validator: any }} deps */
const createNotificationMediator = ({ notificationService, validator }) => {
  const requireActor = (actor) => {
    if (!actor?.id) throw new UnauthorizedError('Authentication required');
    return actor;
  };

  const requireAdmin = (actor) => {
    requireActor(actor);
    if (!isAdmin(actor)) throw new ForbiddenError('Admin access required');
  };

  return {
    /** @param {Actor} actor @param {MediatorInput} [input] @returns {Promise<Envelope>} */
    async listNotifications(actor, { query = {} } = {}) {
      requireActor(actor);
      const { page, limit, unread } = await validator.validate(query, 'notificationListQuery');
      const { rows, count } = await notificationService.list(actor.id, { page, limit, unread });
      return { success: true, data: rows, pagination: { page, limit, total: count, totalPages: Math.ceil(count / limit) } };
    },

    /** @param {Actor} actor @returns {Promise<Envelope>} */
    async getUnreadCount(actor) {
      requireActor(actor);
      return { success: true, data: { count: await notificationService.unreadCount(actor.id) } };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] @returns {Promise<Envelope>} */
    async markRead(actor, { params: { notificationId } = {} } = {}) {
      requireActor(actor);
      const notification = await notificationService.getNotification(notificationId); // NotFoundError when missing
      if (notification.userId !== actor.id) throw new ForbiddenError('Unauthorized to access this notification');
      const updated = await notificationService.markRead(notificationId);
      return { success: true, data: updated, message: 'Notification marked as read' };
    },

    /** @param {Actor} actor @returns {Promise<Envelope>} */
    async markAllRead(actor) {
      requireActor(actor);
      const updated = await notificationService.markAllRead(actor.id);
      return { success: true, data: { updated }, message: 'All notifications marked as read' };
    },

    /** @param {Actor} actor @returns {Promise<Envelope>} */
    async getPreferences(actor) {
      requireActor(actor);
      return { success: true, data: await notificationService.getPreferences(actor.id) };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] @returns {Promise<Envelope>} */
    async updatePreferences(actor, { body } = {}) {
      requireActor(actor);
      const { preferences } = await validator.validate(body, 'notificationPreferencesUpdate');
      const data = await notificationService.updatePreferences(actor.id, preferences);
      return { success: true, data, message: 'Notification preferences updated' };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] @returns {Promise<Envelope>} */
    async registerDevice(actor, { body } = {}) {
      requireActor(actor);
      const { token, platform } = await validator.validate(body, 'notificationDeviceRegister');
      await notificationService.registerDevice(actor.id, token, platform);
      return { success: true, data: {}, message: 'Device registered' };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] @returns {Promise<Envelope>} */
    async unregisterDevice(actor, { body } = {}) {
      requireActor(actor);
      const { token } = await validator.validate(body, 'notificationDeviceRegister');
      await notificationService.unregisterDevice(actor.id, token);
      return { success: true, data: {}, message: 'Device removed' };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] @returns {Promise<Envelope>} */
    async sendNotification(actor, { body } = {}) {
      requireAdmin(actor);
      const input = await validator.validate(body, 'notificationSend');
      const result = await notificationService.sendToUsers(input);
      return {
        success: true,
        data: { notificationIds: result.notifications.map((n) => n.id), skippedUsers: result.skippedUsers },
        message: 'Notification sent'
      };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] @returns {Promise<Envelope>} */
    async getStats(actor, { query = {} } = {}) {
      requireAdmin(actor);
      const { tenantId, period } = await validator.validate(query, 'notificationStatsQuery');
      const since = PERIOD_MS[period] ? new Date(Date.now() - PERIOD_MS[period]) : undefined;
      return { success: true, data: await notificationService.getStats({ tenantId, since }) };
    }
  };
};

module.exports = { createNotificationMediator };
