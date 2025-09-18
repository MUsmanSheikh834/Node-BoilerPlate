const { logger } = require('../../utils/logger');
const { v4: uuidv4 } = require('uuid');
const { publishToRabbit } = require('../../config/queue.config');

const createHandlers = (io, container) => {
  const activeSubscriptions = new Map();

  return {
    async handleSubscribe(socket, data) {
      try {
        const { channel, filters = {} } = data;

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
              socket.join(`order:${filters.orderId}`);
            }
            break;

          case 'notifications':
            socket.join(`notifications:${socket.userId}`);
            break;

          case 'users':
            // if (socket.userRole === 'admin' && filters.userId) {
            socket.join(`user:${filters.userId}`);
            // }
            break;
        }

        socket.emit('subscribed', { channel, filters });

        logger.debug(`Socket ${socket.id} subscribed to ${channel}`);
      } catch (error) {
        logger.error(`Subscribe error: ${error}`);
        socket.emit('error', { message: error.message });
      }
    },

    async handleUnsubscribe(socket, data) {
      try {
        const { channel } = data;

        if (activeSubscriptions.has(socket.id)) {
          activeSubscriptions.get(socket.id).delete(channel);
        }

        // Leave rooms
        const rooms = Array.from(socket.rooms);
        rooms.forEach(room => {
          if (room.startsWith(`${channel}:`)) {
            socket.leave(room);
          }
        });

        socket.emit('unsubscribed', { channel });

        logger.debug(`Socket ${socket.id} unsubscribed from ${channel}`);
      } catch (error) {
        logger.error(`Unsubscribe error: ${error}`);
        socket.emit('error', { message: error.message });
      }
    },
    async handleCreateUser(socket, data) {
      try {

        const parsedData = JSON.parse(data);
        // const validator = container.resolve('userValidator')
        // const validatedData = await validator.validate(JSON.parse(data), 'userCreate');
        const userMediator = container.resolve('userMediator');
        const result = await userMediator.createUser(parsedData);

        socket.emit('register', result)

      } catch (error) {
        logger.error(`Failed to create the user: ${error.message}`)
        socket.emit('error', { message: error.message });
      }
    },
    async handleUserLogin(socket, data) {
      try {
        // const { email, password } = data;      
        const parsedData = JSON.parse(data);
        // const userRepository = container.resolve('userRepository')
        // const userService = container.resolve('userService')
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

        socket.emit('login', result);

      } catch (error) {
        logger.error(`Failed to login: ${error.message}`)
        socket.emit('error', { message: error.message });
      }
    },
    async handleGetUser(socket, data) {
      try {
        const parsedData = JSON.parse(data);
        const { userId } = parsedData;
        // const validator = container.resolve('userValidator')
        // Validate UUID
        if (!userId) {
          throw new Error('Failed to get the user, user Id not found')
        }
        // if (!validator.isUUID(userId)) {
        //   throw new Error('Invalid user ID format');
        // }


        const userMediator = container.resolve('userMediator');
        const result = await userMediator.getUser(userId)
        socket.emit('user:get', result)

      } catch (error) {
        logger.error(`Failed to get the user: ${error}`);
        socket.emit('error', { message: error.message });
      }
    },

    async handleUpdateUser(socket, data) {
      try {
        const parsedData = JSON.parse(data);

        // const validator = container.resolve('userValidator');
        // const validatedData = await validator.validate(JSON.parse(data), 'userUpdate')

        const userMediator = container.resolve('userMediator')
        const result = await userMediator.updateUser(socket.userId, parsedData);

        socket.emit('user:update', result);

      } catch (error) {
        logger.error(`Failed to update the user: ${error}`);
        socket.emit('error', { message: error.message });
      }
    },
    async handleDeleteUser(socket, data) {
      try {

        const userMediator = container.resolve('userMediator')
        const result = await userMediator.deleteUser(socket.userId)
        socket.emit('user:delete', result)
        this.handleDisconnect(socket)
        socket.disconnect(true)

      } catch (error) {
        logger.error(`Failed to delete the user: ${error}`);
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
      try {

        const data = JSON.parse(rawData)
        const { conversationId, parentMessageId } = data;

        const testUserId = socket.user.id;
        const organizationId = socket.user.organizationId;
        let parentMessage = null;

        const conversationMediator = container.resolve('conversationMediator')

        const result = await conversationMediator.createMessage(testUserId, { senderId: testUserId, organizationId, ...data });

        const { toggle } = await conversationMediator.getToggle({ conversationId })
        if (parentMessageId) {
          const rawData = await conversationMediator.getMessages(testUserId, { organizationId, messageId: parentMessageId })
          const rawParent = rawData?.result?.[0]
          parentMessage = { ...rawParent, attachmentLength: rawParent?.attachments?.length || 0 }
        }

        socket.to(conversationId).emit('service:message', { ...result.toJSON(), parentMessage, senderId: testUserId, sender: { id: testUserId, displayName: socket.user.displayName, avatarUrl: socket.user.avatarUrl } });

        const { publishToRabbit } = container.resolve('queue');
        await publishToRabbit('events', 'service.message', { ...result.toJSON(), toggle, senderId: testUserId, sender: { id: testUserId, displayName: socket.user.displayName, avatarUrl: socket.user.avatarUrl }, organizationId })

        if (typeof callback === 'function') {
          callback({ success: true, messageId: result.id });
        }
      } catch (error) {
        console.error(error)
        logger.error(`Fialed to create the messages ${error}`)
        if (typeof callback === 'function') {
          callback({ success: false, error: error.message });
        }
        throw error
      }
    },

    async handleMarkRead(socket, rawData) {
      try {
        const data = JSON.parse(rawData);
        const { conversationId } = data;

        const userId = socket.user.id;

        const conversationMediator = container.resolve('conversationMediator');

        const result = await conversationMediator.markRead(userId, conversationId);

        socket.to(conversationId).emit('service:markRead', result);
      } catch (error) {
        socket.emit('error', { message: error.message });
        logger.error(`Fialed to mark read ${error}`)
        throw error
      }
    },

    async handleUpdateMessage(socket, rawData) {
      try {
        const data = JSON.parse(rawData);
        const { conversationId } = data;

        const userId = socket.user.id;

        const conversationMediator = container.resolve('conversationMediator');

        const result = await conversationMediator.updateMessage(userId, data.messageId, data);
        const response = ({ success: true, messages: result[0] === 1 ? data : "No message updated" });

        socket.to(conversationId).emit('service:message-update', response);
      } catch (error) {
        socket.emit('error', { message: error.message });
        logger.error(`Failed to update message ${error}`)
        throw error
      }
    },

    async handleIdeationMessage(socket, rawData) {
      try {
        const data = JSON.parse(rawData);

        const { conversationId } = data;
        socket.join(conversationId);
        logger.debug("User joined ideation " + conversationId)

        const { id, organizationId } = socket.user;
        const conversationMediator = container.resolve('conversationMediator');
        // return { ... }
        socket.emit('service:ideation-final-message', await conversationMediator.createIdeationMessage(id, { organizationId, ...data, senderId: id, io }))

      } catch (error) {
        console.error(error)
        logger.error(`Failed to create message ${error}`)
        socket.emit('error', {
          message: 'Failed to create message',
          error: error.message
        })
      }
    },

    async handleChatToggle(socket, rawData) {
      try {
        const data = JSON.parse(rawData)
        const { conversationId } = data;

        // socket.join(conversationId);

        const userId = socket.user.id;
        const organizationId = socket.user.organizationId;

        // if (testUserId !== senderId && socket.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')

        const conversationMediator = container.resolve('conversationMediator')

        const result = await conversationMediator.toggle({ userId, organizationId, ...data });

        socket.to(conversationId).emit('service:toggle', result);
        const { publishToRabbit } = container.resolve('queue');
        await publishToRabbit('events', 'service.conversation.toggle', { ...data, organizationId, toggle: result })

      } catch (error) {
        logger.error(`Fialed to change AI toggle in chat ${error}`)
        throw error
      }
    },

    async handleCrewResponse(rawMsg) {

      const msg = JSON.parse(rawMsg);
      const { organizationId, conversationId, corelationId, content, last, parentMessageId } = msg;

      if (!conversationId) throw new Error('conversation id not found');
      if (!corelationId) throw new Error('Corelation id not found');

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
          io.to(conversationId).emit('service:message', { ...msg, ...result.toJSON(), forwarded: false, senderId: aiUserId, sender: { id: aiUserId, displayName: aiDisplayName }, parentMessage })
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
      await actions[msgMeta ? 'broadcast' : 'createAndBroadcast']()

      await cache.addStream(corelationId, 'content', content);

      await actions[last ? 'lastBroadcast' : 'pass']()
      // if (last) {
      //   const finalString = await cache.getStream(corelationId);
      //   const fullResponse = finalString.map(([, fields]) => {
      //     const i = fields.indexOf('content');
      //     return fields[i + 1];
      //   }).join('');
      //   console.log('full resonse ', fullResponse)
      //   await cache.delete(corelationId);
      //   // conversationMediator.updateMessage(process.env.aiUserId,{content: finalString})
      // }

    },

    async handleCreateConversation(socket, data) {
      try {
        const userId = socket.user.id;
        const conversationMediator = container.resolve('conversationMediator');
        const result = await conversationMediator.createConversation(userId, { ...data, organizationId: socket.user.organizationId });
        socket.join(result.id);
        socket.emit('service:new-conversation', {
          success: true,
          conversation: result
        })
      } catch (error) {
        logger.error(`Fialed to create conversations ${error}`)
        throw error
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
      try {
        const { conversationId } = JSON.parse(data);
        socket.join(conversationId);
      } catch (error) {
        logger.error(`Fialed to join conversations ${error}`)
        throw error
      }
    },

    async handleNotificationRead(socket, data) {
      try {
        const { notificationId } = data;

        // Update notification status (implement notification service)
        const { cache } = require('../../config/cache.config');
        await cache.set(
          `notification:read:${notificationId}`,
          { userId: socket.userId, readAt: new Date() },
          86400 // 24 hours
        );

        logger.debug(`Notification ${notificationId} marked as read`);
      } catch (error) {
        logger.error(`Notification read error: ${error}`);
        throw error;
      }
    },

    async handleMarkAllNotificationsRead(socket) {
      try {
        // Mark all notifications as read for user
        await publishToRabbit('events', 'notification.mark-all-read', {
          userId: socket.userId,
          timestamp: new Date()
        });

        logger.debug(`All notifications marked as read for user ${socket.userId}`);
      } catch (error) {
        logger.error(`Mark all notifications read error: ${error}`);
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
        ).catch(err => logger.error('Failed to update user status:', err));
      }
    }
  };
};

module.exports = { createHandlers };