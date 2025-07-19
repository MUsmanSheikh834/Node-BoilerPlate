const { logger } = require('../../utils/logger');
const { authMiddleware } = require('./middleware');
const { createHandlers } = require('./handlers');

const {wrapWithValidation} = require("./validatorWrapper");

const setupSocketServer = (io, container) => {
  // Apply authentication middleware
  io.use(authMiddleware(io, container)); // pass io here to deal with

  // Create namespace for different features
  const chatNamespace = io.of('/chat');
  const notificationNamespace = io.of('/notifications');
  const trackingNamespace = io.of('/tracking');

  // Get handlers
  const handlers = createHandlers(io, container);

  // Main namespace
  io.on('connection', (socket) => {
    logger.info(`Client connected: ${socket.id}`, {
      userId: socket.userId,
      userRole: socket.userRole
    });

    // Join user room
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
    }


    const eventSchemas = {
      'order:create': 'orderCreate',
      'order:update': 'orderUpdate',
      'order:getAll':'orderQuery',

      'user:update': 'userUpdate',

      'login':'login',
      'register':'userCreate'
    }

    socket.use(async ([eventName, data], next) => {
      
      try {
        const parsedData = JSON.parse(data);
        let validator = parsedData;        

        if(eventName.includes("order")){
          validator = container.resolve("orderValidator");
        }

        if(['user', 'login', 'register'].some(keyword => eventName.includes(keyword))){
          validator = container.resolve("userValidator");
        }

        // // Validate UUID
        if ((parsedData.userId !== undefined) && (!validator.isUUID(parsedData.userId))) {
            throw new Error('Invalid user ID format');
        }

        let validatedData = parsedData;
        const schemaKey = eventSchemas[eventName];

        if (schemaKey) {                      
          validatedData = await validator.validate(parsedData, schemaKey);
        }
        return next(null, [eventName, validatedData]);

      } catch (error) {
        logger.error(`Error wwhile validating: ${error}`);
        socket.emit('error', { message: 'Data not valid' });
        return;
      }
      
    })
    // socket.onAnyOutgoing((eventName, ...args) => {
    //   console.log("eventName " + eventName)
    //   console.log("args " + args)

    // })
    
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