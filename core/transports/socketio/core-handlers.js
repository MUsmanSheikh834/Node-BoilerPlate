// Socket.IO handlers that are transport plumbing, not domain code, so they stay in core (phase 5c): channel
// subscriptions (rooms), presence (user:status, offline on disconnect) and the chat namespace's message handler.
// Moved verbatim from src/edge/socketio/handlers.js.
const { logger } = require('../../logger/logger');
const { publishToRabbit } = require('../../config/queue');
const { ForbiddenError, ValidationError } = require('../../errors/errors');
const { toObject, actorOf } = require('./helpers');

const createCoreSocketHandlers = (io, container) => {
  const activeSubscriptions = new Map();

  return {
    async handleSubscribe(socket, data) {
      try {
        const { channel, filters = {} } = toObject(data);

        // Validate channel
        const allowedChannels = ['orders', 'notifications', 'users'];
        if (!allowedChannels.includes(channel)) {
          throw new Error('Invalid channel');
        }

        // Store subscription
        if (!activeSubscriptions.has(socket.id)) {
          activeSubscriptions.set(socket.id, new Set());
        }

        activeSubscriptions.get(socket.id).add(channel);

        // Join appropriate rooms based on channel and filters
        switch (channel) {
          case 'orders':
            socket.join(`orders:${socket.userId}`);
            if (filters.orderId) {
              // Only the owner (or an admin) may join an order room; the mediator throws otherwise
              await container.resolve('orderMediator').getOrder(actorOf(socket), { params: { orderId: filters.orderId } });
              socket.join(`order:${filters.orderId}`);
            }
            break;

          case 'notifications':
            socket.join(`notifications:${socket.userId}`);
            break;

          case 'users':
            // LEGACY (old code): if (socket.userRole === 'admin' && filters.userId) {
            if (!filters.userId || (filters.userId !== socket.userId && socket.userRole !== 'admin')) {
              throw new ForbiddenError('Not allowed to subscribe to this user');
            }
            socket.join(`user:${filters.userId}`);
            // LEGACY (old code): }
            break;
        }

        socket.emit('subscribed', { channel, filters });

        logger.debug({ socketId: socket.id, channel }, 'Socket subscribed');
      } catch (error) {
        logger.error({ err: error }, 'Subscribe error');
        socket.emit('error', { message: error.message });
      }
    },

    async handleUnsubscribe(socket, data) {
      try {
        const { channel } = toObject(data);

        if (activeSubscriptions.has(socket.id)) {
          activeSubscriptions.get(socket.id).delete(channel);
        }

        // Leave rooms
        const rooms = Array.from(socket.rooms);
        rooms.forEach(room => {
          if (room.startsWith(`${channel}:`) || (channel === 'orders' && room.startsWith('order:'))) {
            socket.leave(room);
          }
        });

        socket.emit('unsubscribed', { channel });

        logger.debug({ socketId: socket.id, channel }, 'Socket unsubscribed');
      } catch (error) {
        logger.error({ err: error }, 'Unsubscribe error');
        socket.emit('error', { message: error.message });
      }
    },
    async handleUserStatus(socket, data) {
      try {
        const { status } = toObject(data);
        const validStatuses = ['online', 'away', 'busy', 'offline'];

        if (!validStatuses.includes(status)) {
          throw new Error('Invalid status');
        }

        // Update user status in cache
        const { cache } = require('../../config/cache');
        await cache.set(
          `user:status:${socket.userId}`,
          { status, lastSeen: new Date() },
          300 // 5 minutes
        );

        // Broadcast to user's contacts (implement contact system)
        socket.broadcast.emit('user:status-changed', {
          userId: socket.userId,
          status
        });

        logger.debug({ userId: socket.userId, status }, 'User status changed');
      } catch (error) {
        logger.error({ err: error }, 'User status error');
        socket.emit('error', { message: error.message });
      }
    },

    async handleChatMessage(socket, data) {
      try {
        const { recipientId, message, type = 'text' } = toObject(data);

        // Validate message
        if (typeof recipientId !== 'string' || !recipientId) {
          throw new ValidationError('recipientId is required');
        }
        if (typeof message !== 'string' || message.trim().length === 0) {
          throw new ValidationError('Message cannot be empty');
        }
        if (message.length > 2000) {
          throw new ValidationError('Message cannot exceed 2000 characters');
        }

        // Store message (implement message service)
        const messageData = {
          id: Date.now().toString(),
          senderId: socket.userId,
          recipientId,
          message,
          type,
          timestamp: new Date(),
          read: false
        };

        // Publish to queue for persistence
        await publishToRabbit('events', 'chat.message', messageData);

        return messageData;
      } catch (error) {
        logger.error({ err: error }, 'Chat message error');
        throw error;
      }
    },

    handleDisconnect(socket) {
      // Clean up subscriptions
      activeSubscriptions.delete(socket.id);

      // Update user status to offline
      if (socket.userId) {
        const { cache } = require('../../config/cache');
        cache.set(
          `user:status:${socket.userId}`,
          { status: 'offline', lastSeen: new Date() },
          300
        ).catch(err => logger.error({ err }, 'Failed to update user status'));
      }
    }
  };
};

module.exports = { createCoreSocketHandlers };
