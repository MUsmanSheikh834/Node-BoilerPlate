const { logger } = require('../../utils/logger');
const { v4: uuidv4 } = require('uuid');
const { publishToRabbit } = require('../../config/queue.config');
const { ForbiddenError, ValidationError } = require('../../utils/errors');

// Payloads normally arrive already parsed/validated by defineSocketPerformanceMiddleware; tolerate raw JSON strings
// when a handler is called directly
const toObject = (data) => {
  const value = typeof data === 'string' ? toObject(data) : data;
  return value && typeof value === 'object' ? value : {};
};

// Expected application errors (4xx) are reported to the client only; log unexpected ones
const logUnexpected = (error, message) => {
  if (!error.statusCode || error.statusCode >= 500) logger.error({ err: error }, message);
};

const createHandlers = (io, container) => {
  const actorOf = (socket) => (socket.userId ? { id: socket.userId, role: socket.userRole } : null);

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
    async handleCreateUser(socket, data) {
      try {

        const parsedData = toObject(data);
        // const validator = container.resolve('userValidator')
        // LEGACY (old code): const validatedData = await validator.validate(JSON.parse(data), 'userCreate');
        // const validatedData = await validator.validate(toObject(data), 'userCreate');
        const userMediator = container.resolve('userMediator');
        const result = await userMediator.createUser(actorOf(socket), { body: parsedData });

        socket.emit('register', result)

      } catch (error) {
        logUnexpected(error, 'Failed to create the user')
        socket.emit('error', { message: error.message });
      }
    },
    async handleUserLogin(socket, data) {
      try {
        // const { email, password } = data;
        const parsedData = toObject(data);
        // const userRepository = container.resolve('userRepository')
        // const userService = container.resolve('userService')
        const authMediator = container.resolve("authMediator");
        const result = await authMediator.login(null, { body: parsedData }, { jwt: io.jwt });


        // Find user by email
        // const user = await userRepository.findByEmail(email);

        // if (!user) {
        //   throw new Error('Invalid credentials');
        // }

        // Check if account is locked
        // if (user.isLocked()) {
        //   throw new Error('Account is locked. Please try again later');
        // }

        // // Verify password
        // const isValidPassword = await user.comparePassword(password);

        // if (!isValidPassword) {
        //   // Increment login attempts
        //   await user.incrementLoginAttempts();
        //   throw new Error('Invalid credentials');
        // }

        // // Check if account is active
        // if (user.status !== 'active') {
        //   throw new Error('Account is not active');
        // }

        // Reset login attempts
        // await user.resetLoginAttempts();

        // Update last login
        // await userService.updateLastLogin(user.id);

        // Generate tokens
        // const accessToken = await io.jwt.sign({
        //   id: user.id,
        //   email: user.email,
        //   role: user.role
        // });

        // const refreshToken = uuidv4();

        // socket.emit('login', {
        //   success: true,
        //   user: user.toJSON(),
        //   accessToken,
        //   refreshToken,
        //   expiresIn: 1000 * 60 * 60 * 24 * 7
        // })

        socket.emit('login', result);

      } catch (error) {
        logUnexpected(error, 'Failed to login')
        socket.emit('error', { message: error.message });
      }
    },
    async handleGetUser(socket, data) {
      try {
        const parsedData = toObject(data);
        const { userId } = parsedData;
        // const validator = container.resolve('userValidator')
        // Validate UUID
        if (!userId) {
          throw new ValidationError('Failed to get the user, user Id not found')
        }
        // if (!validator.isUUID(userId)) {
        //   throw new Error('Invalid user ID format');
        // }


        const userMediator = container.resolve('userMediator');
        const result = await userMediator.getUser(actorOf(socket), { params: { userId } })
        socket.emit('user:get', result)

      } catch (error) {
        logUnexpected(error, 'Failed to get the user');
        socket.emit('error', { message: error.message });
      }
    },

    async handleUpdateUser(socket, data) {
      try {
        const parsedData = toObject(data);

        // const validator = container.resolve('userValidator');
        // LEGACY (old code): const validatedData = await validator.validate(JSON.parse(data), 'userUpdate')
        // const validatedData = await validator.validate(toObject(data), 'userUpdate')

        const userMediator = container.resolve('userMediator')
        const result = await userMediator.updateUser(actorOf(socket), { params: { userId: socket.userId }, body: parsedData });

        socket.emit('user:update', result);

      } catch (error) {
        logUnexpected(error, 'Failed to update the user');
        socket.emit('error', { message: error.message });
      }
    },
    async handleDeleteUser(socket, data) {
      try {

        const userMediator = container.resolve('userMediator')
        const result = await userMediator.deleteUser(actorOf(socket), { params: { userId: socket.userId } })
        socket.emit('user:delete', result)
        this.handleDisconnect(socket)
        socket.disconnect(true)

      } catch (error) {
        logUnexpected(error, 'Failed to delete the user');
        socket.emit('error', { message: error.message });
      }
    },

    async handleOrderCreate(socket, data) {
      try {
        // const validator = container.resolve('orderValidator');
        const parsedData = toObject(data);
        // const validatedData = await validator.validate(parsedData, 'orderCreate');

        const orderMediator = container.resolve('orderMediator');

        const result = await orderMediator.createOrder(actorOf(socket), { body: parsedData });

        socket.emit('order:create', result);

      } catch (error) {
        logUnexpected(error, 'Order creation error');
        socket.emit('error', { message: 'Cannot create order' });
      }
    },

    async handleGetOrder(socket, data) {
      try {

        const parsedData = toObject(data);

        const orderId = parsedData.orderId;

        const orderMediator = container.resolve('orderMediator');
        // const validator = container.resolve('orderValidator');
        // // Validate UUID
        // if (!validator.isUUID(userId)) {
        //     throw new Error('Invalid user ID format');
        // }

        const result = await orderMediator.getOrder(actorOf(socket), { params: { orderId } });

        socket.emit('order:get', result);

      } catch (error) {
        logUnexpected(error, 'Order get error');
        socket.emit('error', { message: 'Failed to get order' });
      }
    },

    async handleGetAllOrders(socket, data) {
      try {
        const parsedData = toObject(data);

        // LEGACY (old code): const parsedData = JSON.parse(data);
        const { page = 1, limit = 20, status } = parsedData;

        // LEGACY (old code): For non-admins, only show their own orders
        const orderMediator = container.resolve('orderMediator');

        const query = { page, limit, status, userId: parsedData.userId };

        const result = await orderMediator.listOrders(actorOf(socket), { query });
        socket.emit('order:getAll', result);

      } catch (error) {
        logUnexpected(error, 'Order get error');
        socket.emit('error', { message: 'Failed to get order' });
      }
    },

    async handleOrderTracking(socket, data) {
      try {
        // Verify user owns the order
        const { orderId } = toObject(data);
        // Verify the user owns the order (owner-or-admin enforced by the mediator)
        const { data: order } = await container.resolve('orderMediator').getOrder(actorOf(socket), { params: { orderId } });

        // Join order room for updates
        socket.join(`order:${orderId}`);

        // Send current order status
        socket.emit('order:status', {
          orderId: order.id,
          status: order.status,
          trackingNumber: order.trackingNumber,
          updatedAt: order.updatedAt
        });

        logger.debug({ socketId: socket.id, orderId }, 'Socket tracking order');
      } catch (error) {
        logger.error({ err: error }, 'Order tracking error');
        socket.emit('error', { message: 'Order not found or unauthorized' });
      }
    },

    async handleCancelOrder(socket, data) {
      try {
        const parsedData = toObject(data);

        const { orderId, reason } = parsedData;

        if (!reason) {
          throw new Error('Cancellation reason is required');
        }

        const orderMediator = container.resolve('orderMediator');
        const result = await orderMediator.cancelOrder(actorOf(socket), { params: { orderId }, body: { reason } });

        socket.emit('order:cancel', result);
        // legacy event name kept for existing clients
        socket.emit('order:delete', result);

      } catch (error) {
        logUnexpected(error, 'Order deleting error');
        socket.emit('error', { message: 'Order not found or unauthorized' });
      }
    },

    async handleOrderUpdate(socket, data) {
      try {
        const parseData = toObject(data)
        const { status, orderId, trackingNumber, carrier, notes } = parseData;
        // trackingNumber / carrier / notes are validated top-level fields; fold them into the status metadata
        const metadata = { ...(parseData.metadata || {}), ...(trackingNumber && { trackingNumber }), ...(carrier && { carrier }), ...(notes && { notes }) };
        if (!orderId) throw new ValidationError('orderId is required');

        // Check admin authorization
        // Validate status
        const validStatuses = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'];
        if (!validStatuses.includes(status)) {
          throw new Error('Invalid order status');
        }
        // const validator = container.resolve('orderValidator')
        const orderMediator = container.resolve('orderMediator')
        // const validatedData = await validator.validate(parseData, 'orderUpdate');

        const result = await orderMediator.updateOrderStatus(actorOf(socket), { params: { orderId }, body: { ...metadata, status } });

        // Emit update to all subscribers
        socket.server.to(`order:${orderId}`).emit('order:updated',
          result
        );

        // Publish to Redis for cross-instance communication
        // const { getRedisClient } = require('../../config/cache.config');
        // const publisher = getRedisClient();

        // await publisher.publish('socket:broadcast', JSON.stringify({
        //   type: 'order:status-changed',
        //   userId: result.userId,
        //   trackingNumber: result.trackingNumber,
        //   payload: {
        //     orderId: result.id,
        //     status: result.status,
        //     updatedAt: result.updatedAt
        //   }
        // }));

        socket.emit('order:update', { orderId });

      } catch (error) {
        logUnexpected(error, 'Order update error');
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
        const { cache } = require('../../config/cache.config');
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

    async handlePublicOrderTracking(socket, data) {
      try {
        const { trackingNumber } = toObject(data);
        if (typeof trackingNumber !== 'string' || !/^[A-Za-z0-9-]{3,64}$/.test(trackingNumber)) {
          throw new ValidationError('Invalid tracking number');
        }

        // Get tracking info (implement tracking service)
        const trackingInfo = {
          trackingNumber,
          status: 'in_transit',
          lastUpdate: new Date(),
          estimatedDelivery: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          events: [
            {
              status: 'picked_up',
              location: 'Origin Facility',
              timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000)
            },
            {
              status: 'in_transit',
              location: 'Distribution Center',
              timestamp: new Date()
            }
          ]
        };

        return trackingInfo;
      } catch (error) {
        logger.error({ err: error }, 'Public tracking error');
        throw error;
      }
    },

    handleDisconnect(socket) {
      // Clean up subscriptions
      activeSubscriptions.delete(socket.id);

      // Update user status to offline
      if (socket.userId) {
        const { cache } = require('../../config/cache.config');
        cache.set(
          `user:status:${socket.userId}`,
          { status: 'offline', lastSeen: new Date() },
          300
        ).catch(err => logger.error({ err }, 'Failed to update user status'));
      }
    }
  };
};

module.exports = { createHandlers };