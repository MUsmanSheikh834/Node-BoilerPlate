const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const { logger } = require('../../utils/logger');
const { serviceRegistry } = require('./service-registry');

const PROTO_PATH = path.join(__dirname, 'protos', 'service.proto');

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
});

const proto = grpc.loadPackageDefinition(packageDefinition);

const createGrpcHandlers = (container) => {
  return {
    // User service handlers
    async GetUser(call, callback) {
      try {
        const { user_id } = call.request;
        const { userService } = container;
        
        const user = await userService.getUserById(user_id);
        
        callback(null, {
          user: {
            id: user.id,
            email: user.email,
            username: user.username,
            first_name: user.firstName,
            last_name: user.lastName,
            role: user.role,
            status: user.status,
            created_at: user.createdAt.toISOString()
          }
        });
      } catch (error) {
        logger.error('gRPC GetUser error:', error);
        callback({
          code: grpc.status.NOT_FOUND,
          message: error.message
        });
      }
    },

    async CreateUser(call, callback) {
      try {
        const userData = call.request;
        const { userService } = container;
        
        const user = await userService.createUser({
          email: userData.email,
          username: userData.username,
          password: userData.password,
          firstName: userData.first_name,
          lastName: userData.last_name
        });
        
        callback(null, {
          user: {
            id: user.id,
            email: user.email,
            username: user.username,
            first_name: user.firstName,
            last_name: user.lastName,
            created_at: user.createdAt.toISOString()
          }
        });
      } catch (error) {
        logger.error('gRPC CreateUser error:', error);
        callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: error.message
        });
      }
    },

    async ListUsers(call, callback) {
      try {
        const { page = 1, limit = 20 } = call.request;
        const { userService } = container;
        
        const result = await userService.listUsers({}, { page, limit });
        
        callback(null, {
          users: result.users.map(user => ({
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
        logger.error('gRPC ListUsers error:', error);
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
            user_id: order.userId,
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
        
        const order = await orderService.createOrder(orderData.user_id, {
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
            user_id: order.userId,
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
        const { user_id, status } = call.request;
        
        const filters = { userId: user_id };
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

const startGrpcServer = async (container) => {
  const server = new grpc.Server();
  const handlers = createGrpcHandlers(container);

  // Add services with registry
  server.addService(proto.app.UserService.service, {
    GetUser: handlers.GetUser,
    CreateUser: handlers.CreateUser,
    ListUsers: handlers.ListUsers
  });
  
  server.addService(proto.app.OrderService.service, {
    GetOrder: handlers.GetOrder,
    CreateOrder: handlers.CreateOrder,
    StreamOrders: handlers.StreamOrders,
    OrderUpdates: handlers.OrderUpdates
  });

  // Register services in service registry
  serviceRegistry.registerService('app.UserService', proto.app.UserService, PROTO_PATH);
  serviceRegistry.registerService('app.OrderService', proto.app.OrderService, PROTO_PATH);

  // Enable server reflection - Correct implementation
  try {
    const { ReflectionService } = require('@grpc/reflection');
    
    // Create reflection service with the loaded package definition
    const reflection = new ReflectionService(packageDefinition);
    reflection.addToServer(server);
    
    logger.info('✅ gRPC server reflection enabled successfully');
  } catch (reflectionError) {
    logger.warn('⚠️  gRPC server reflection setup failed:', reflectionError.message);
    logger.info('💡 You can still test gRPC services using proto files directly');
  }
  
  // Start server
  const port = process.env.GRPC_PORT || 50051;
  
  return new Promise((resolve, reject) => {
    server.bindAsync(
      `0.0.0.0:${port}`,
      grpc.ServerCredentials.createInsecure(),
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
        methods: ['GetUser', 'CreateUser', 'ListUsers'],
        description: 'User management service'
      },
      {
        name: 'app.OrderService', 
        methods: ['GetOrder', 'CreateOrder', 'StreamOrders', 'OrderUpdates'],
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