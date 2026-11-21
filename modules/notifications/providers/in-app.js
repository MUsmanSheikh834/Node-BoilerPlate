// In-app channel: the notification is already persisted; this pushes it to the user's Socket.IO room
// (`user:<id>` on /notifications) through the existing Redis `socket:broadcast` bridge. Always enabled.
const { logger } = require('../../../core/logger/logger');

module.exports = {
  name: 'in_app',
  isEnabled: () => true,
  async send(notification) {
    const { getRedis } = require('../../../core/config/cache');
    const redis = getRedis();
    if (!redis) return { skipped: true, reason: 'no_realtime' };
    try {
      await redis.publish('socket:broadcast', JSON.stringify({
        type: 'notification:new',
        userId: notification.userId,
        payload: {
          id: notification.id,
          type: notification.type,
          title: notification.title,
          body: notification.body,
          data: notification.data,
          priority: notification.priority,
          createdAt: notification.createdAt
        }
      }));
    } catch (err) {
      // The row is persisted, so the user sees it on the next fetch; a missed live push is not a delivery failure
      logger.warn({ err, notificationId: notification.id }, 'In-app realtime emit failed');
      return { skipped: true, reason: 'realtime_failed' };
    }
    return { providerMessageId: notification.id };
  }
};
