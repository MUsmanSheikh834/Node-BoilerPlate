// Socket.IO handlers of the notifications module (`/notifications` namespace: `notification:mark-read`,
// `notification:mark-all-read`), moved verbatim from src/edge/socketio/handlers.js (phase 5c). The namespace itself
// (authentication, personal room, the `notification:new` pub/sub broadcast) is core plumbing.
// Loaded through the manifest (`transports.socket`).
const { logger } = require('../../core/logger/logger');
const { ValidationError } = require('../../core/errors/errors');
const { toObject, actorOf } = require('../../core/transports/socketio/helpers');

const createSocketHandlers = (io, container) => {
  const handlers = {
    async handleNotificationRead(socket, data) {
      // LEGACY (old code): Update notification status (implement notification service)
      try {
        const { notificationId } = toObject(data);
        if (typeof notificationId !== 'string' || !notificationId) {
          throw new ValidationError('notificationId is required');
        }

        // Owner-only: the notification mediator checks that the notification belongs to this socket's user
        await container.resolve('notificationMediator').markRead(actorOf(socket), { params: { notificationId } });

        // LEGACY: only cached a read marker for 24h, never touched the notification itself
        // const { cache } = require('../../config/cache.config');
        // await cache.set(
        //   `notification:read:${socket.userId}:${notificationId}`,
        //   { userId: socket.userId, readAt: new Date() },
        //   86400 // 24 hours
        // );

        logger.debug({ notificationId }, 'Notification marked as read');
      } catch (error) {
        logger.error({ err: error }, 'Notification read error');
        throw error;
      }
    },

    async handleMarkAllNotificationsRead(socket) {
      try {
        // LEGACY (old code): Mark all notifications as read for user
        await container.resolve('notificationMediator').markAllRead(actorOf(socket));

        // LEGACY: published an event nobody consumed
        // await publishToRabbit('events', 'notification.mark-all-read', {
        //   userId: socket.userId,
        //   timestamp: new Date()
        // });

        logger.debug({ userId: socket.userId }, 'All notifications marked as read');
      } catch (error) {
        logger.error({ err: error }, 'Mark all notifications read error');
        throw error;
      }
    },

  };
  return {
    handlers,
    namespaces: {
      '/notifications': [
        {
          event: 'notification:mark-read',
          handle: async (socket, data) => {
            try {
              await handlers.handleNotificationRead(socket, data);
              socket.emit('notification:marked-read', { notificationId: data.notificationId });
            } catch (error) {
              socket.emit('error', { message: error.message });
            }
          }
        },
        {
          event: 'notification:mark-all-read',
          handle: async (socket) => {
            try {
              await handlers.handleMarkAllNotificationsRead(socket);
              socket.emit('notification:all-marked-read');
            } catch (error) {
              socket.emit('error', { message: error.message });
            }
          }
        }
      ]
    }
  };
};

module.exports = createSocketHandlers;
