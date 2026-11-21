const { logger } = require('../../logger/logger');
const { authMiddleware, defineSocketPerformanceMiddleware } = require('./middleware');
const { createHandlers } = require('../../../src/edge/socketio/handlers');
const setupSocketServer = (io, container) => {
  // Apply authentication middleware
  // Main namespace: anonymous sockets may connect, but only 'login' / 'register' are served to them
  io.use(authMiddleware(io, container, { allowAnonymous: true }));
  io.use(defineSocketPerformanceMiddleware(container, { publicEvents: ['login', 'register'] }));

  // Create namespace for different features
  const chatNamespace = io.of('/chat');
  const notificationNamespace = io.of('/notifications');
  const trackingNamespace = io.of('/tracking');

  // Get handlers
  const handlers = createHandlers(io, container);


  // Main namespace
  io.on('connection', (socket) => {
    logger.info({ socketId: socket.id, userId: socket.userId, userRole: socket.userRole }, 'Client connected');

    // Join user room
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
    }


    // socket.use(validationMiddleware(socket, container))

    // Register event handlers
    socket.on('subscribe', (data) => handlers.handleSubscribe(socket, data));
    socket.on('unsubscribe', (data) => handlers.handleUnsubscribe(socket, data));
    socket.on('register', (data) => handlers.handleCreateUser(socket, data));
    socket.on('login', (data) => handlers.handleUserLogin(socket, data));

    // Order events
    socket.on('order:track', (data) => handlers.handleOrderTracking(socket, data));
    socket.on('order:update', (data) => handlers.handleOrderUpdate(socket, data));
    socket.on("order:create", (data) => handlers.handleOrderCreate(socket, data));
    socket.on("order:get", (data) => handlers.handleGetOrder(socket, data));
    socket.on("order:getAll", (data) => handlers.handleGetAllOrders(socket, data));
    socket.on("order:cancel", (data) => handlers.handleCancelOrder(socket, data));

    // User events
    socket.on('user:status', (data) => handlers.handleUserStatus(socket, data));
    socket.on('user:get', (data) => handlers.handleGetUser(socket, data));
    socket.on('user:update', (data) => handlers.handleUpdateUser(socket, data));
    socket.on('user:delete', (data) => handlers.handleDeleteUser(socket, data));


    // Handle disconnection
    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'Client disconnected');
      handlers.handleDisconnect(socket);
    });

    // Error handling
    socket.on('error', (error) => {
      logger.error({ err: error, socketId: socket.id }, 'Socket error');
    });
  });

  // Chat namespace
  chatNamespace.use(authMiddleware(io, container));
  chatNamespace.use(defineSocketPerformanceMiddleware(container));
  chatNamespace.on('connection', (socket) => {
    logger.info({ socketId: socket.id, userId: socket.userId }, 'Chat client connected');

    // Personal room: recipients are addressed as user:<id>
    socket.join(`user:${socket.userId}`);

    socket.on('message:send', async (data) => {
      try {
        const message = await handlers.handleChatMessage(socket, data);

        // Emit to recipient
        chatNamespace.to(`user:${message.recipientId}`).emit('message:receive', message);

        // Acknowledge to sender
        socket.emit('message:sent', { messageId: message.id });
      } catch (error) {
        socket.emit('error', { message: error.message });
      }
    });

    socket.on('typing:start', (data) => {
      if (typeof data?.recipientId !== 'string') return socket.emit('error', { message: 'recipientId is required' });
      chatNamespace.to(`user:${data.recipientId}`).emit('typing:started', {
        userId: socket.userId
      });
    });

    socket.on('typing:stop', (data) => {
      if (typeof data?.recipientId !== 'string') return socket.emit('error', { message: 'recipientId is required' });
      chatNamespace.to(`user:${data.recipientId}`).emit('typing:stopped', {
        userId: socket.userId
      });
    });
  });

  // Notification namespace
  notificationNamespace.use(authMiddleware(io, container));
  notificationNamespace.use(defineSocketPerformanceMiddleware(container));
  notificationNamespace.on('connection', (socket) => {
    logger.info({ socketId: socket.id, userId: socket.userId }, 'Notification client connected');

    // Personal room: the pub/sub bridge emits notification:new to user:<id> on this namespace
    socket.join(`user:${socket.userId}`);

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
    logger.info({ socketId: socket.id }, 'Tracking client connected');

    socket.on('track:order', async (data) => {
      try {
        const trackingInfo = await handlers.handlePublicOrderTracking(socket, data);
        socket.emit('tracking:update', trackingInfo);

        // Join tracking room
        socket.join(`tracking:${trackingInfo.trackingNumber}`);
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
  const { getRedis } = require('../../config/cache');
  const subscriber = getRedis().duplicate();
  io.redisSubscriber = subscriber; // closed by the app onClose hook

  subscriber.on('error', (err) => logger.error({ err }, 'Socket broadcast subscriber error'));
  subscriber.subscribe('socket:broadcast').catch((err) => logger.error({ err }, 'Failed to subscribe to socket:broadcast'));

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
          logger.warn({ type: data.type }, 'Unknown broadcast type');
      }
    } catch (error) {
      logger.error({ err: error }, 'Redis pub/sub error');
    }
  });
};

module.exports = setupSocketServer;