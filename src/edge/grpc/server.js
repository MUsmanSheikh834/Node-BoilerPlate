const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const { logger } = require('../../utils/logger');
const { serviceRegistry } = require('./service-registry');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');

const PROTO_PATH = path.join(__dirname, 'protos', 'service.proto');

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
});

const proto = grpc.loadPackageDefinition(packageDefinition);

const createGrpcHandlers = (container, jwt) => {
  return {

    async Login(call, callback) {
      try {
        const { email, password } = call.request;
        const userRepository = container.resolve('userRepository')
        const userService = container.resolve('userService')

        // Find user by email
        const user = await userRepository.findByEmail(email);

        if (!user) {
          throw new Error('Invalid credentials');
        }

        // Check if account is locked
        if (user.isLocked()) {
          throw new Error('Account is locked. Please try again later');
        }

        // Verify password
        const isValidPassword = await user.comparePassword(password);

        if (!isValidPassword) {
          // Increment login attempts
          await user.incrementLoginAttempts();
          throw new Error('Invalid credentials');
        }

        // Check if account is active
        if (user.status !== 'active') {
          throw new Error('Account is not active');
        }

        // Reset login attempts
        await user.resetLoginAttempts();

        // Update last login
        await userService.updateLastLogin(user.id);

        // Generate tokens
        const accessToken = await jwt.sign({
          id: user.id,
          email: user.email,
          role: user.role
        });

        const refreshToken = uuidv4();

        // Store refresh token (in production, store in database)
        // console.log('this is the cache', container.resolve('cache'))
        await container.resolve('cache').cache.set(
          `refresh_token:${refreshToken}`,
          { userId: user.id },
          30 * 24 * 60 * 60 // 30 days
        );

        logger.info(`User logged in: ${user.id}`);

        callback(null, {
          success: true,
          data: {
            user: user.toJSON(),
            accessToken,
            refreshToken,
            expiresIn: 604800 // 7 days
          }
        })

      } catch (error) {
        logger.error(`gRPC login failed ${error}`);
        callback({
          code: grpc.status.NOT_FOUND,
          message: error.message
        });
      }
    },

    // User service handlers
    async GetUser(call, callback) {
      try {
        const { userId } = call.request;
        const userMediator = container.resolve('userMediator')
        // const { userService } = container;

        const returnedData = await userMediator.getUser(userId);
        callback(null, returnedData);

      } catch (error) {
        logger.error(`gRPC GetUser error ${error}`);
        callback({
          code: grpc.status.NOT_FOUND,
          message: error.message
        });
      }
    },

    async CreateUser(call, callback) {
      try {
        const data = call.request;

        const validator = container.resolve('userValidator');
        const userData = await validator.validate(data, 'userCreate');
        const userMediator = container.resolve('userMediator');

        const returnedData = await userMediator.createUser(userData);

        callback(null, returnedData);

      } catch (error) {
        logger.error(`gRPC CreateUser error ${error}`);
        callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: error.message
        });
      }
    },

    async UpdateUser(call, callback) {
      try {
        const { userId } = call.request;
        if (!userId) throw new Error('Failed to update the user, id is required')

        const validator = container.resolve('userValidator')
        const userMediator = container.resolve('userMediator')

        const validatedData = await validator.validate(call.request, 'userUpdate');

        const updatedUser = await userMediator.updateUser(userId, validatedData)

        callback(null, { ...updatedUser })

      } catch (error) {
        logger.error(`gRPC UpdateUser error: ${error}`);
        callback({
          code: grpc.status.INTERNAL,
          message: error.message
        });
      }
    },
    async DeleteUser(call, callback) {
      try {
        const { userId } = call.request;

        const userMediator = container.resolve('userMediator')
        const returnedData = await userMediator.deleteUser(userId)

        callback(null, returnedData);

      } catch (error) {
        logger.error(`gRPC delete user error: ${error}`);
        callback({
          code: grpc.status.INTERNAL,
          message: error.message
        });
      }
    },

    async ListUsers(call, callback) {
      try {
        const { page = 1, limit = 20, status, role, search } = call.request;

        const filters = {};
        if (status) filters.status = status;
        if (role) filters.role = role;

        const metaData = { filters, page, limit, search }

        const userMediator = container.resolve('userMediator');

        const result = await userMediator.listUsers(metaData);

        callback(null, {
          users: result.data.map(user => ({
            id: user.id,
            email: user.email,
            username: user.username,
            first_name: user.firstName,
            last_name: user.lastName,
            role: user.role,
            status: user.status
          })),
          total: result.total,
          page: result.page,
          total_pages: result.totalPages
        });
      } catch (error) {
        logger.error(`gRPC ListUsers error: ${error}`);
        callback({
          code: grpc.status.INTERNAL,
          message: error.message
        });
      }
    },

    // Order service handlers
    async GetOrder(call, callback) {
      try {
        const { order_id } = call.request;
        const { orderService } = container;

        const order = await orderService.getOrderById(order_id);

        callback(null, {
          order: {
            id: order.id,
            order_number: order.orderNumber,
            userId: order.userId,
            status: order.status,
            total: order.total,
            currency: order.currency,
            created_at: order.createdAt.toISOString()
          }
        });
      } catch (error) {
        logger.error('gRPC GetOrder error:', error);
        callback({
          code: grpc.status.NOT_FOUND,
          message: error.message
        });
      }
    },

    async CreateOrder(call, callback) {
      try {
        const orderData = call.request;
        const { orderService } = container;

        const order = await orderService.createOrder(orderData.userId, {
          items: orderData.items.map(item => ({
            productId: item.product_id,
            name: item.name,
            price: parseFloat(item.price),
            quantity: item.quantity
          })),
          shippingAddress: {
            fullName: orderData.shipping_address.full_name,
            street: orderData.shipping_address.street,
            city: orderData.shipping_address.city,
            state: orderData.shipping_address.state,
            country: orderData.shipping_address.country,
            postalCode: orderData.shipping_address.postal_code,
            phone: orderData.shipping_address.phone
          },
          paymentMethod: orderData.payment_method
        });

        callback(null, {
          order: {
            id: order.id,
            order_number: order.orderNumber,
            userId: order.userId,
            status: order.status,
            total: order.total.toString(),
            created_at: order.createdAt.toISOString()
          }
        });
      } catch (error) {
        logger.error('gRPC CreateOrder error:', error);
        callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: error.message
        });
      }
    },

    // Stream handlers
    async StreamOrders(call) {
      try {
        const { orderService } = container;
        const { userId, status } = call.request;

        const filters = { userId: userId };
        if (status) filters.status = status;

        const orders = await orderService.listOrders(filters);

        for (const order of orders) {
          call.write({
            order: {
              id: order.id,
              order_number: order.orderNumber,
              status: order.status,
              total: order.total.toString(),
              created_at: order.createdAt.toISOString()
            }
          });
        }

        call.end();
      } catch (error) {
        logger.error('gRPC StreamOrders error:', error);
        call.destroy({
          code: grpc.status.INTERNAL,
          message: error.message
        });
      }
    },

    // Bidirectional streaming
    async OrderUpdates(call) {
      const { orderService } = container;

      call.on('data', async (request) => {
        try {
          const { order_id, status } = request;

          const order = await orderService.updateOrderStatus(order_id, status);

          call.write({
            order: {
              id: order.id,
              status: order.status,
              updated_at: new Date().toISOString()
            }
          });
        } catch (error) {
          logger.error('gRPC OrderUpdates error:', error);
        }
      });

      call.on('end', () => {
        call.end();
      });
    }
  };
};

function withAuth(handler, jwt, container) {

  const allowList = [
    './app.UserService.CreateUser'
  ]

  return async (call, callback) => {
    const path = call.call?.handler?.path; // e.g., "/app.UserService/GetUser"

    if (allowList.includes(path)) {
      return handler(call, callback);
    }

    try {
      const auth = call.metadata.get('authorization')[0];
      const [scheme, token] = auth?.split(' ') ?? [];

      if (scheme !== 'Bearer' || !token) {
        throw new Error('Invalid or missing token');
      }

      const decoded = await jwt.verify(token);

      const userRepo = container.resolve('userRepository');
      const user = await userRepo.findById(decoded.id);

      if (!user || user.status !== 'active') {
        throw new Error('User not authorized');
      }

      // Attach user to call if needed
      call.user = user;

      return handler(call, callback);
    } catch (err) {
      return callback({
        code: grpc.status.UNAUTHENTICATED,
        message: err.message
      });
    }
  };
}

const startGrpcServer = async (container, jwt) => {

  let server;

  try {

    server = new grpc.Server();

    const handlers = createGrpcHandlers(container, jwt);

    // Add services with registry
    server.addService(proto.app.AuthService.service, {
      Register: handlers.CreateUser,
      Login: handlers.Login
    })

    server.addService(proto.app.UserService.service, {
      GetUser: withAuth(handlers.GetUser, jwt, container),
      UpdateUser: withAuth(handlers.UpdateUser, jwt, container),
      DeleteUser: withAuth(handlers.DeleteUser, jwt, container),
      ListUsers: withAuth(handlers.ListUsers, jwt, container),
    });

    server.addService(proto.app.OrderService.service, {
      GetOrder: withAuth(handlers.GetOrder, jwt, container),
      CreateOrder: withAuth(handlers.CreateOrder, jwt, container),
      StreamOrders: withAuth(handlers.StreamOrders, jwt, container),
      OrderUpdates: withAuth(handlers.OrderUpdates, jwt, container)
    });

    // Register services in service registry
    serviceRegistry.registerService('app.UserService', proto.app.UserService, PROTO_PATH);
    serviceRegistry.registerService('app.OrderService', proto.app.OrderService, PROTO_PATH);
    serviceRegistry.registerService('app.AuthService', proto.app.AuthService, PROTO_PATH);

    // Enable server reflection - Correct implementation
    const { ReflectionService } = require('@grpc/reflection');

    // Create reflection service with the loaded package definition
    const reflection = new ReflectionService(packageDefinition);
    reflection.addToServer(server);

    logger.info('✅ gRPC server reflection enabled successfully');
  } catch (reflectionError) {
    console.error('reflection error', reflectionError)
    logger.warn('⚠️  gRPC server reflection setup failed:', reflectionError.message);
    logger.info('💡 You can still test gRPC services using proto files directly');
  }

  // Start server
  const port = process.env.GRPC_PORT || 50051;
  const grpcDir = './src/edge/grpc/';

  let serverCredentials;

  try {

    serverCredentials = grpc.ServerCredentials.createSsl(
      fs.readFileSync(`${grpcDir}/certs/ca.crt`),
      [{ private_key: fs.readFileSync(`${grpcDir}/certs/server.key`), cert_chain: fs.readFileSync(`${grpcDir}/certs/server.crt`) }],
      true // Request client certificate
    );

  } catch (error) {
    logger.error(`Failed to secure the server ${error} shifting to insecure`)
    serverCredentials = grpc.ServerCredentials.createInsecure();
  }

  return new Promise((resolve, reject) => {
    server.bindAsync(
      `0.0.0.0:${port}`,
      serverCredentials,
      (error, boundPort) => {
        if (error) {
          logger.error('Failed to start gRPC server:', error);
          reject(error);
          return;
        }

        server.start();
        logger.info(`✅ gRPC server running on port ${boundPort}`);
        logger.info(`🔍 Available services: app.UserService, app.OrderService`);
        logger.info(`💡 Test with: grpcurl -plaintext localhost:${boundPort} list`);

        // Print service registry info
        serviceRegistry.printServiceInfo();

        // Export service discovery
        const discoveryPath = path.join(__dirname, '../../docs/grpc-services.json');
        try {
          serviceRegistry.exportServiceDiscovery(discoveryPath);
        } catch (err) {
          logger.warn('Could not export service discovery:', err.message);
        }

        resolve(server);
      }
    );
  });
};

// Service discovery helper - returns available services info
const getServiceInfo = () => {
  return {
    services: [
      {
        name: 'app.UserService',
        methods: ['GetUser', 'DeleteUesr', 'UpdateUser', 'ListUsers'],
        description: 'User management service'
      },
      {
        name: 'app.OrderService',
        methods: ['GetOrder', 'CreateOrder', 'StreamOrders', 'OrderUpdates'],
        description: 'Order management service with streaming support'
      },
      {
        name: 'app.AuthService',
        methods: ['Login', 'Register'],
        description: 'Order management service with streaming support'
      }
    ],
    proto_file: 'service.proto',
    package: 'app'
  };
};

module.exports = {
  startGrpcServer,
  getServiceInfo
};