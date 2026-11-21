const { logger } = require('../../logger/logger');
const { authMiddleware, defineSocketPerformanceMiddleware } = require('./middleware');
const { getTransportHandlers } = require('../../modules/modules');
const { createCoreSocketHandlers } = require('./core-handlers');

// Namespaces a module may contribute events to (manifest `transports.socket`, `namespaces`). The namespace policy
// (authentication, personal room) is core plumbing; the events themselves come from the modules (phase 5c).
const MODULE_NAMESPACES = ['/notifications', '/tracking'];

const setupSocketServer = (io, container) => {
  const core = createCoreSocketHandlers(io, container);
  const handlers = core;

  // Handlers come from the enabled modules; each returns { handlers, events?, namespaces? }
  const mainEvents = [];
  const namespaceEvents = {};
  for (const { module: moduleName, factory } of getTransportHandlers('socket')) {
    const contribution = factory(io, container, { handleDisconnect: core.handleDisconnect });
    mainEvents.push(...(contribution.events || []));
    for (const [ns, events] of Object.entries(contribution.namespaces || {})) {
      if (!MODULE_NAMESPACES.includes(ns)) throw new Error(`modules/${moduleName}: unknown Socket.IO namespace "${ns}" (allowed: ${MODULE_NAMESPACES.join(', ')})`);
      (namespaceEvents[ns] ||= []).push(...events);
    }
  }
  // Anonymous sockets may connect to the main namespace, but only the events a module marks `public` are served to them
  const publicEvents = mainEvents.filter((e) => e.public).map((e) => e.event);

  // Apply authentication middleware
  // Main namespace: anonymous sockets may connect, but only the public events ('login' / 'register') are served to them
  io.use(authMiddleware(io, container, { allowAnonymous: true }));
  io.use(defineSocketPerformanceMiddleware(container, { publicEvents }));

  // Create namespace for different features
  const chatNamespace = io.of('/chat');
  const notificationNamespace = io.of('/notifications');
  const trackingNamespace = io.of('/tracking');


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

    // User status (presence)
    socket.on('user:status', (data) => handlers.handleUserStatus(socket, data));

    // Module events: register / login (auth), order:* (orders), user:get / update / delete (users)
    for (const { event, handle } of mainEvents) socket.on(event, (data) => handle(socket, data));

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

    for (const { event, handle } of namespaceEvents['/notifications'] || []) socket.on(event, (data) => handle(socket, data));
  });

  // Tracking namespace (public)
  trackingNamespace.on('connection', (socket) => {
    logger.info({ socketId: socket.id }, 'Tracking client connected');

    for (const { event, handle } of namespaceEvents['/tracking'] || []) socket.on(event, (data) => handle(socket, data));
  });

  // Subscribe to Redis pub/sub for cross-instance communication
  setupRedisPubSub(io, container);

  return io;
};

const setupRedisPubSub = (io, _container) => {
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