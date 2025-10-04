// const { logger } = require('../../utils/logger');
const { v4: uuidv4 } = require('uuid');
const { publishToRabbit } = require('../../config/queue.config');

const createHandlers = (io, container) => {
  const activeSubscriptions = new Map();
  const { logger } = container.resolve('logger')

  return {
    async handleSubscribe(socket, data) {
      logger.debug(`Socket ${socket.id} attempting to subscribe to channel ${data.channel}`);
      try {
        const { channel, filters = {} } = data;

        // Validate channel
        const allowedChannels = ['orders', 'notifications', 'users'];
        if (!allowedChannels.includes(channel)) {
          logger.warn(`Invalid channel subscription attempt: ${channel}`);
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
            logger.debug(`Socket ${socket.id} joining orders room for user ${socket.userId}`);
            socket.join(`orders:${socket.userId}`);
            if (filters.orderId) {
              logger.debug(`Socket ${socket.id} joining specific order room: ${filters.orderId}`);
              socket.join(`order:${filters.orderId}`);
            }
            break;

          case 'notifications':
            logger.debug(`Socket ${socket.id} joining notifications room for user ${socket.userId}`);
            socket.join(`notifications:${socket.userId}`);
            break;

          case 'users':
            // if (socket.userRole === 'admin' && filters.userId) {
            logger.debug(`Socket ${socket.id} joining user room: ${filters.userId}`);
            socket.join(`user:${filters.userId}`);
            // }
            break;
        }

        socket.emit('subscribed', { channel, filters });

        logger.info(`Socket ${socket.id} successfully subscribed to channel ${channel}`);
      } catch (error) {
        logger.error(`Subscribe error: ${error}`);
        socket.emit('error', { message: error.message });
      }
    },

    async handleUnsubscribe(socket, data) {
      logger.debug(`Socket ${socket.id} attempting to unsubscribe from channel ${data.channel}`);
      try {
        const { channel } = data;

        if (activeSubscriptions.has(socket.id)) {
          logger.debug(`Removing ${channel} subscription for socket ${socket.id}`);
          activeSubscriptions.get(socket.id).delete(channel);
        } else {
          logger.debug(`No active subscriptions found for socket ${socket.id}`);
        }

        // Leave rooms
        const rooms = Array.from(socket.rooms);
        rooms.forEach(room => {
          if (room.startsWith(`${channel}:`)) {
            logger.debug(`Socket ${socket.id} leaving room: ${room}`);
            socket.leave(room);
          }
        });

        socket.emit('unsubscribed', { channel });

        logger.info(`Socket ${socket.id} successfully unsubscribed from channel ${channel}`);
      } catch (error) {
        logger.error(`Unsubscribe error: ${error}`);
        socket.emit('error', { message: error.message });
      }
    },
    async handleCreateUser(socket, data) {
      logger.debug('Handling user creation request', { socketId: socket.id });
      try {
        const parsedData = JSON.parse(data);
        logger.debug('Parsed user creation data', {
          socketId: socket.id,
          email: parsedData.email // logging only non-sensitive fields
        });

        const userMediator = container.resolve('userMediator');
        const result = await userMediator.createUser(parsedData);

        logger.info(`User created successfully with ID: ${result.id}`);
        socket.emit('register', result);

      } catch (error) {
        logger.error(`Failed to create user: ${error.message}`);
        socket.emit('error', { message: error.message });
      }
    },
    async handleUserLogin(socket, data) {
      logger.debug(`Socket ${socket.id} attempting to login`);
      try {
        const parsedData = JSON.parse(data);
        logger.debug(`Processing login request for email: ${parsedData.email}`);

        const authMediator = container.resolve("authMediator");
        const result = await authMediator.login(parsedData, io.jwt);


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

        logger.info(`User ${result.user?.id} logged in successfully`);
        socket.emit('login', result);

      } catch (error) {
        logger.error(`Login attempt failed: ${error.message}`);
        socket.emit('error', { message: error.message });
      }
    },
    async handleGetUser(socket, data) {
      logger.debug('Handling get user request', { socketId: socket.id });
      try {
        const parsedData = JSON.parse(data);
        const { userId } = parsedData;

        logger.debug('Parsed get user request data', {
          socketId: socket.id,
          requestedUserId: userId
        });

        if (!userId) {
          logger.warn('Get user request missing userId', { socketId: socket.id });
          throw new Error('Failed to get the user, user Id not found')
        }
        // if (!validator.isUUID(userId)) {
        //   throw new Error('Invalid user ID format');
        // }


        const userMediator = container.resolve('userMediator');
        const result = await userMediator.getUser(userId);

        logger.info('User retrieved successfully', {
          socketId: socket.id,
          requestedUserId: userId
        });
        socket.emit('user:get', result);

      } catch (error) {
        logger.error('Failed to get user', {
          socketId: socket.id,
          requestedUserId: userId,
          error: error.message,
          stack: error.stack
        });
        socket.emit('error', { message: error.message });
      }
    },

    async handleUpdateUser(socket, data) {
      logger.debug('Handling user update request', { socketId: socket.id, userId: socket.userId });
      try {
        const parsedData = JSON.parse(data);
        logger.debug('Parsed user update data', {
          socketId: socket.id,
          userId: socket.userId,
          updateFields: Object.keys(parsedData)
        });

        const userMediator = container.resolve('userMediator')
        const result = await userMediator.updateUser(socket.userId, parsedData);

        logger.info('User updated successfully', {
          socketId: socket.id,
          userId: socket.userId,
          updateFields: Object.keys(parsedData)
        });
        socket.emit('user:update', result);

      } catch (error) {
        logger.error('Failed to update user', {
          socketId: socket.id,
          userId: socket.userId,
          error: error.message,
          stack: error.stack
        });
        socket.emit('error', { message: error.message });
      }
    },
    async handleDeleteUser(socket, data) {
      logger.debug('Handling user deletion request', { socketId: socket.id, userId: socket.userId });
      try {
        const userMediator = container.resolve('userMediator')
        const result = await userMediator.deleteUser(socket.userId);

        logger.info('User deleted successfully', {
          socketId: socket.id,
          userId: socket.userId
        });
        socket.emit('user:delete', result);

        logger.debug('Disconnecting socket after user deletion', { socketId: socket.id });
        this.handleDisconnect(socket);
        socket.disconnect(true);

      } catch (error) {
        logger.error('Failed to delete user', {
          socketId: socket.id,
          userId: socket.userId,
          error: error.message,
          stack: error.stack
        });
        socket.emit('error', { message: error.message });
      }
    },

    async handleUserStatus(socket, data) {
      try {
        const { status } = data;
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

        logger.debug(`User ${socket.userId} status changed to ${status}`);
      } catch (error) {
        logger.error(`User status error: ${error}`);
        socket.emit('error', { message: error.message });
      }
    },

    async handleChatMessage(socket, rawData, callback) {
      logger.debug(`Socket ${socket.id} sending new chat message`);
      try {
        const data = JSON.parse(rawData);
        const { conversationId, parentMessageId } = data;

        logger.debug(`Processing message for conversation: ${conversationId}${parentMessageId ? ' with parent message' : ''}`);

        const testUserId = socket.user.id;
        const organizationId = socket.user.organizationId;

        const conversationMediator = container.resolve('conversationMediator')

        const payload = await conversationMediator.createMessage(testUserId, { senderId: testUserId, organizationId, ...data });
        // const { toggle } = await conversationMediator.getToggle({ conversationId })
        // if (parentMessageId) {
        //   const rawData = await conversationMediator.getMessages(testUserId, { organizationId, messageId: parentMessageId })
        //   const rawParent = rawData?.result?.[0]
        //   parentMessage = { ...rawParent, attachmentLength: rawParent?.attachments?.length || 0 }
        // }

        // const payloadToSend = { ...result.toJSON(), parentMessage, senderId: testUserId, sender: { id: testUserId, displayName: socket.user.displayName, avatarUrl: socket.user.avatarUrl } }

        socket.to(conversationId).emit('service:message', payload);

        // const { publishToRabbit } = container.resolve('queue');
        // await publishToRabbit('events', 'service.message', { ...payloadToSend, organizationId, toggle });

        logger.info(`Message ${payload.id} created and broadcasted to conversation ${conversationId}`);

        if (typeof callback === 'function') {
          callback({ success: true, message: payload });
        }
      } catch (error) {
        logger.error(`Failed to create chat message: ${error.message}`);
        if (typeof callback === 'function') {
          callback({ success: false, error: error.message });
        }
      }
    },

    async handleMarkRead(socket, rawData) {
      logger.debug(`Socket ${socket.id} marking messages as read`);
      try {
        const data = JSON.parse(rawData);
        const { conversationId } = data;

        logger.debug(`Processing mark read for conversation: ${conversationId}`);

        const userId = socket.user.id;

        const conversationMediator = container.resolve('conversationMediator');

        const result = await conversationMediator.markRead(userId, conversationId);

        logger.info(`Messages marked as read in conversation ${conversationId}`);
        socket.to(conversationId).emit('service:markRead', result);
      } catch (error) {
        socket.emit('error', { message: error.message });
        logger.error(`Fialed to mark read ${error}`)
        throw error
      }
    },

    async handleUpdateMessage(socket, rawData) {
      logger.debug('Handling message update request', {
        socketId: socket.id,
        userId: socket.user?.id
      });
      try {
        const data = JSON.parse(rawData);
        const { conversationId } = data;

        logger.debug('Parsed message update data', {
          socketId: socket.id,
          conversationId,
          messageId: data.messageId
        });

        const userId = socket.user.id;

        const conversationMediator = container.resolve('conversationMediator');

        const result = await conversationMediator.updateMessage(userId, data.messageId, data);
        const response = ({ success: true, messages: result[0] === 1 ? data : "No message updated" });

        logger.info('Message updated successfully', {
          socketId: socket.id,
          userId: socket.user.id,
          conversationId,
          messageId: data.messageId
        });
        socket.to(conversationId).emit('service:message-update', response);
      } catch (error) {
        socket.emit('error', { message: error.message });
        logger.error(`Failed to update message ${error}`)
        throw error
      }
    },

    async handleDeleteMessage(socket, rawData, callback) {
      logger.info('Socket: Delete message handler started')
      try {
        const data = JSON.parse(rawData);
        const { messageId } = data;

        const conversationMediator = container.resolve('conversationMediator');
        const result = await conversationMediator.deleteMessage({ messageId, userId: socket.user.id });

        let resultObj;
        if (result) {
          resultObj = { success: true, message: 'Message deleted successfully' };
        } else {
          resultObj = { success: false, message: 'Message not found or not eligible for deletion' };
        }
      } catch (error) {
        logger.error('Socket handler: Failed to delete the message ' + error)
        resultObj = { success: false, message: error.message };
      }
      if (callback && typeof callback == 'function')
        callback(resultObj);
      logger.info('Socket: Delete message handler ended')
    },

    async handleIdeationMessage(socket, rawData) {
      logger.debug('Handling ideation message request', {
        socketId: socket.id,
        userId: socket.user?.id
      });
      try {
        const data = JSON.parse(rawData);

        const { conversationId } = data;
        logger.debug('Parsed ideation message data', {
          socketId: socket.id,
          conversationId
        });

        socket.join(conversationId);
        logger.debug("User joined ideation " + conversationId)

        const { id, organizationId } = socket.user;
        const conversationMediator = container.resolve('conversationMediator');
        // return { ... }
        const result = await conversationMediator.createIdeationMessage(id, {
          organizationId,
          ...data,
          senderId: id,
          io
        });

        logger.info('Ideation message created successfully', {
          socketId: socket.id,
          userId: id,
          conversationId,
          organizationId
        });

        socket.emit('service:ideation-final-message', result);

      } catch (error) {
        logger.error('Failed to create ideation message', {
          socketId: socket.id,
          userId: socket.user?.id,
          conversationId: data?.conversationId,
          organizationId: socket.user?.organizationId,
          error: error.message,
          stack: error.stack
        });
        socket.emit('error', {
          message: 'Failed to create message',
          error: error.message
        });
      }
    },

    async handleChatToggle(socket, rawData) {
      logger.debug('Handling chat toggle request', {
        socketId: socket.id,
        userId: socket.user?.id
      });
      try {
        const data = JSON.parse(rawData);
        const { conversationId } = data;

        logger.debug('Parsed chat toggle data', {
          socketId: socket.id,
          conversationId
        });

        const userId = socket.user.id;
        const organizationId = socket.user.organizationId;

        // if (testUserId !== senderId && socket.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')

        const conversationMediator = container.resolve('conversationMediator')

        const result = await conversationMediator.toggle({ userId, organizationId, ...data });

        logger.info('Chat toggle updated successfully', {
          socketId: socket.id,
          userId,
          conversationId,
          organizationId,
          toggleState: result
        });

        socket.to(conversationId).emit('service:toggle', result);

        logger.debug(`Publishing toggle event to queue for conversation ${conversationId}`);
        const { publishToRabbit } = container.resolve('queue');
        await publishToRabbit('events', 'service.conversation.toggle', {
          ...data,
          organizationId,
          toggle: result
        });

      } catch (error) {
        logger.error(`Failed to change AI toggle in chat: ${error.message}`);
        throw error;
      }
    },

    async handleCrewResponse(rawMsg) {
      logger.debug('Processing crew response');

      const msg = JSON.parse(rawMsg);
      const { organizationId, conversationId, corelationId, content, last, parentMessageId } = msg;

      logger.debug(`Handling crew response for conversation ${conversationId} (correlation: ${corelationId})`);

      if (!conversationId) {
        logger.error('Missing conversation ID in crew response');
        throw new Error('conversation id not found');
      }
      if (!corelationId) {
        logger.error('Missing correlation ID in crew response');
        throw new Error('Corelation id not found');
      }

      const conversationMediator = container.resolve('conversationMediator');
      const cache = container.resolve('cache').cache;
      const msgMeta = await cache.get(`${corelationId}:meta`);
      const aiUserId = process.env.AI_USER_ID;
      const aiDisplayName = process.env.AI_DISPLAY_NAME;
      let parentMessage = null;

      if (parentMessageId) {
        const rawData = await conversationMediator.getMessages(aiUserId, { organizationId, messageId: parentMessageId })
        parentMessage = rawData?.result?.[0]
      }

      const actions = {
        'createAndBroadcast': async () => {
          const result = await conversationMediator.createMessage(aiUserId, { organizationId, senderId: aiUserId, forwarded: false, ...msg });
          io.to(conversationId).emit('service:message', { ...msg, ...result, forwarded: false, senderId: aiUserId, sender: { id: aiUserId, displayName: aiDisplayName }, parentMessage })
          await cache.set(`${corelationId}:meta`, { id: result.id, conversationId: msg.conversationId, organizationId: msg.organizationId });
        },
        'broadcast': async () => {
          io.to(conversationId).emit('service:message-update', { ...msg, ...msgMeta, forwarded: false, senderId: aiUserId, sender: { id: aiUserId, displayName: aiDisplayName }, parentMessage })
        },
        'lastBroadcast': async () => {
          const finalString = await cache.getStream(corelationId);
          const fullResponse = finalString.map(([, fields]) => {
            const i = fields.indexOf('content');
            return fields[i + 1];
          }).join('');

          const conversationMediator = container.resolve('conversationMediator');
          const msgMeta = await cache.get(`${corelationId}:meta`)
          const { conversationId, id, organizationId } = msgMeta;
          await conversationMediator.updateMessage(process.env.AI_USER_ID, id, { content: fullResponse, organizationId, conversationId })
          await cache.delete(`${corelationId}:meta`);
          await cache.delete(corelationId);
        },
        'pass': () => { }

      }

      // if (!msgMeta) {
      //   const result = await conversationMediator.createMessage(aiUserId, { organizationId, senderId: aiUserId, forwarded: false, ...msg });
      //   io.to(conversationId).emit('service:message', { ...msg, id: result.id, forwarded: false, senderId: aiUserId })
      //   await cache.set(`${corelationId}:meta`, { id: result.id });
      // }
      // else io.to(conversationId).emit('service:message-update', { ...msg, ...msgMeta, forwarded: false, senderId: aiUserId })
      const actionType = msgMeta ? 'broadcast' : 'createAndBroadcast';
      logger.debug(`Executing crew response action: ${actionType}`);

      await actions[actionType]();

      logger.debug('Adding content to stream', {
        conversationId,
        corelationId,
        contentLength: content.length
      });

      await cache.addStream(corelationId, 'content', content);

      if (last) {
        logger.info('Processing final crew response message', {
          conversationId,
          corelationId
        });
      }

      await actions[last ? 'lastBroadcast' : 'pass']();

    },

    async handleBeat(socket, data, callback) {
      logger.info('socket.handlers: handle beat started')
      try {

        const userId = socket.user.id;
        const conversationMediator = container.resolve('conversationMediator')
        await conversationMediator.handleHeartBeat(userId, JSON.parse(data))
        if (typeof callback === 'function') {
          callback({ success: true, message: 'Beat successfull' });
        }
        logger.info('socket.handlers: handle beat ended')
      }
      catch (error) {
        logger.error('Failed to handle the heart beat ' + error)
        if (typeof callback === 'function') {
          callback({ success: false, message: error.message });
        }
      }
    },

    async handleCreateConversation(socket, data) {
      logger.debug('Handling create conversation request', {
        socketId: socket.id,
        userId: socket.user?.id,
        organizationId: socket.user?.organizationId
      });
      try {
        const userId = socket.user.id;
        const conversationMediator = container.resolve('conversationMediator');

        logger.debug('Creating new conversation', {
          socketId: socket.id,
          userId,
          conversationType: data?.type
        });

        const result = await conversationMediator.createConversation(userId, {
          ...data,
          organizationId: socket.user.organizationId
        });

        logger.debug('Joining conversation room', {
          socketId: socket.id,
          conversationId: result.id
        });
        socket.join(result.id);

        logger.info('Conversation created successfully', {
          socketId: socket.id,
          userId,
          conversationId: result.id,
          organizationId: socket.user.organizationId
        });

        socket.emit('service:new-conversation', {
          success: true,
          conversation: result
        });
      } catch (error) {
        logger.error('Failed to create conversation', {
          socketId: socket.id,
          userId: socket.user?.id,
          organizationId: socket.user?.organizationId,
          error: error.message,
          stack: error.stack
        });
        throw error;
      }
    },

    async summarizeChat(socket, data) {
      try {
        const { id, organizationId } = socket.user;
        const jsonData = JSON.parse(data);
        const conversationMediator = container.resolve('conversationMediator');
        socket.emit('service:summary-final-message', { ...await conversationMediator.summarizeChat(id, { organizationId, ...jsonData, io }) })
      } catch (error) {
        logger.error(`Failed to summarize chat ${error}`)
        socket.emit('error', `Failed to summarize chat ${error}`)
      }
    },

    async joinNewConversation(socket, data) {
      logger.debug('Handling join conversation request', {
        socketId: socket.id,
        userId: socket.user?.id
      });
      try {
        const { conversationId } = JSON.parse(data);

        logger.debug('Joining conversation room', {
          socketId: socket.id,
          conversationId
        });

        socket.join(conversationId);

        logger.info('Successfully joined conversation', {
          socketId: socket.id,
          userId: socket.user?.id,
          conversationId
        });
      } catch (error) {
        logger.error('Failed to join conversation', {
          socketId: socket.id,
          userId: socket.user?.id,
          error: error.message,
          stack: error.stack
        });
        throw error;
      }
    },

    async handleNotificationRead(socket, data) {
      logger.debug('Handling mark notification as read', {
        socketId: socket.id,
        userId: socket.userId
      });
      try {
        const { notificationId } = data;

        logger.debug(`Processing read status for notification ${notificationId}`);

        // Update notification status (implement notification service)
        const { cache } = require('../../config/cache.config');
        await cache.set(
          `notification:read:${notificationId}`,
          { userId: socket.userId, readAt: new Date() },
          86400 // 24 hours
        );

        logger.info(`Notification ${notificationId} marked as read by user ${socket.userId}`);
      } catch (error) {
        logger.error(`Failed to mark notification as read: ${error.message}`);
        throw error;
      }
    },

    async handleMarkAllNotificationsRead(socket) {
      logger.debug(`Socket ${socket.id} marking all notifications as read`);
      try {
        logger.debug(`Publishing mark all read event for user ${socket.userId}`);

        // Mark all notifications as read for user
        await publishToRabbit('events', 'notification.mark-all-read', {
          userId: socket.userId,
          timestamp: new Date()
        });

        logger.info(`All notifications marked as read for user ${socket.userId}`);
      } catch (error) {
        logger.error(`Failed to mark all notifications as read: ${error.message}`);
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
        ).catch(err => logger.error(`Failed to update user status: ${err.message}`));
      }
    }
  };
};

module.exports = { createHandlers };