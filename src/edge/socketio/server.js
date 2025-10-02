require('dotenv').config();
const { logger } = require('../../utils/logger');
const { authMiddleware, defineSocketPerformanceMiddleware } = require('./middleware');
const { createHandlers } = require('./handlers');
const setupSocketServer = async (io, container) => {
  // Apply authentication middleware
  io.use(authMiddleware(io, container)); // pass io here to deal with
  io.use(defineSocketPerformanceMiddleware(container)); // pass io here to deal with

  // Create namespace for different features
  const chatNamespace = io.of('/chat');
  const notificationNamespace = io.of('/notifications');
  const trackingNamespace = io.of('/tracking');

  // Get handlers
  const handlers = createHandlers(io, container);

  const { consumeFromRabbit } = container.resolve('queue');

  await consumeFromRabbit('service.crew-response', handlers.handleCrewResponse)
  // Main namespace
  io.on('connection', async (socket) => {
    const { id, organizatoinId } = socket.user;
    logger.info(`Client connected: ${socket.id}`, {
      userId: id,
      organizatoinId
    });

    // this was designed to join a user when new conversation is created but it won't work
    // await consumeFromRabbit('service.server.new-conversation', data => {
    //   logger.info('conversation-join event received', data)
    //   const { conversationId, userId } = JSON.parse(data);
    //   if (socket.user.id === userId) socket.join(conversationId)
    // })

    const conversationMediator = container.resolve('conversationMediator')
    const conversationMeta = await conversationMediator.getConversations(id, { limit: null, organizatoinId })

    conversationMeta.conversations.forEach(ele => socket.join(ele.id))

    // Join user room
    if (socket.user?.id) {
      logger.info(`Client joinde in user:${socket.user.id}`)
      socket.join(`user:${socket.user.id}`);
    }


    // Register event handlers
    socket.on('subscribe', (data) => handlers.handleSubscribe(socket, data));
    socket.on('unsubscribe', (data) => handlers.handleUnsubscribe(socket, data));
    socket.on('register', (data) => handlers.handleCreateUser(socket, data));
    socket.on('login', (data) => handlers.handleUserLogin(socket, data));

    // User events
    socket.on('user:status', (data) => handlers.handleUserStatus(socket, data));
    socket.on('user:get', (data) => handlers.handleGetUser(socket, data));
    socket.on('user:update', (data) => handlers.handleUpdateUser(socket, data));
    socket.on('user:delete', (data) => handlers.handleDeleteUser(socket, data));

    socket.on('test:connect', (data) => socket.emit('connect', { status: true }));

    //services event
    socket.on('service:message', (data, callback) => handlers.handleChatMessage(socket, data, callback));
    socket.on('service:toggle', (data) => handlers.handleChatToggle(socket, data));
    socket.on('service:markRead', (data) => handlers.handleMarkRead(socket, data));
    socket.on('service:message-update', (data) => handlers.handleUpdateMessage(socket, data));
    socket.on('service:ideation-message', (data) => handlers.handleIdeationMessage(socket, data));
    socket.on('service:join-conversation', (data) => handlers.joinNewConversation(socket, data));
    socket.on('service:summarize-conversation', (data) => handlers.summarizeChat(socket, data));
    socket.on('service:delete-message', (data, callback) => handlers.handleDeleteMessage(socket, data, callback));
    socket.on('service:beat', (data, callback) => handlers.handleBeat(socket, data, callback));




    // Handle disconnection
    socket.on('disconnect', (reason) => {
      logger.info(`Client disconnected: ${socket.id}`, { reason });
      handlers.handleDisconnect(socket);
    });

    // Error handling
    socket.on('error', (error) => {
      logger.error(`Socket error for ${socket.id}:`, error);
    });
  });

  // Chat namespace
  chatNamespace.use(authMiddleware(container));
  chatNamespace.on('connection', (socket) => {
    logger.info(`Chat client connected: ${socket.id}`);

    socket.on('message:send', async (data) => {
      try {
        const message = await handlers.handleChatMessage(socket, data);

        // Emit to recipient
        chatNamespace.to(`user:${data.recipientId}`).emit('message:receive', message);

        // Acknowledge to sender
        socket.emit('message:sent', { messageId: message.id });
      } catch (error) {
        socket.emit('error', { message: error.message });
      }
    });

    socket.on('typing:start', (data) => {
      chatNamespace.to(`user:${data.recipientId}`).emit('typing:started', {
        userId: socket.userId
      });
    });

    socket.on('typing:stop', (data) => {
      chatNamespace.to(`user:${data.recipientId}`).emit('typing:stopped', {
        userId: socket.userId
      });
    });
  });

  // Notification namespace
  notificationNamespace.use(authMiddleware(container));
  notificationNamespace.on('connection', (socket) => {
    logger.info(`Notification client connected: ${socket.id}`);

    socket.on('notification:mark-read', async (data) => {
      try {
        await handlers.handleNotificationRead(socket, data);
        socket.emit('notification:marked-read', { notificationId: data.notificationId });
      } catch (error) {
        socket.emit('error', { message: error.message });
      }
    });

    socket.on('notification:mark-all-read', async () => {
      try {
        await handlers.handleMarkAllNotificationsRead(socket);
        socket.emit('notification:all-marked-read');
      } catch (error) {
        socket.emit('error', { message: error.message });
      }
    });
  });

  // Tracking namespace (public)
  trackingNamespace.on('connection', (socket) => {
    logger.info(`Tracking client connected: ${socket.id}`);

    socket.on('track:order', async (data) => {
      try {
        const trackingInfo = await handlers.handlePublicOrderTracking(socket, data);
        socket.emit('tracking:update', trackingInfo);

        // Join tracking room
        socket.join(`tracking:${data.trackingNumber}`);
      } catch (error) {
        socket.emit('error', { message: 'Invalid tracking number' });
      }
    });
  });

  // Subscribe to Redis pub/sub for cross-instance communication
  setupRedisPubSub(io, container);

  return io;
};

const setupRedisPubSub = (io, container) => {
  const { getRedis } = require('../../config/cache.config');
  const subscriber = getRedis().duplicate();

  subscriber.subscribe('socket:broadcast');

  subscriber.on('message', (channel, message) => {
    try {
      const data = JSON.parse(message);

      switch (data.type) {
        case 'order:status-changed':
          io.to(`user:${data.userId}`).emit('order:status-changed', data.payload);
          io.of('/tracking').to(`tracking:${data.trackingNumber}`).emit('tracking:update', data.payload);
          break;

        case 'notification:new':
          io.of('/notifications').to(`user:${data.userId}`).emit('notification:new', data.payload);
          break;

        case 'user:updated':
          io.to(`user:${data.userId}`).emit('user:updated', data.payload);
          break;

        default:
          logger.warn(`Unknown broadcast type: ${data.type}`);
      }
    } catch (error) {
      logger.error('Redis pub/sub error:', error);
    }
  });
};

module.exports = setupSocketServer;