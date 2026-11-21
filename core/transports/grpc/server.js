const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const { logger } = require('../../logger/logger');
const { serviceRegistry } = require('./service-registry');
// LEGACY: unused (uuidv4 is not referenced)
// const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const { getTransportHandlers } = require('../../modules/modules');
const withAuth = require('./middleware');

// The proto and certs stay in src/edge/grpc (the PROTO_PATH / GRPC_CERT_DIR defaults point there and a .proto cannot be shimmed);
// paths are computed from the repo root. The handlers live in modules/<name>/grpc.js (manifest `transports.grpc`, phase 5c).
const GRPC_DIR = path.join(__dirname, '..', '..', '..', 'src', 'edge', 'grpc');
const PROTO_PATH = path.join(GRPC_DIR, 'protos', 'service.proto');

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
});

const proto = grpc.loadPackageDefinition(packageDefinition);


const startGrpcServer = async (container, jwt) => {

  const isProduction = process.env.NODE_ENV === 'production';
  const server = new grpc.Server();

  // Handlers come from the enabled modules (manifest `transports.grpc`): [{ service, public?, handlers }] each.
  // A `public` contribution (AuthService) is served without a token; every other method goes through withAuth.
  const implementations = new Map(); // 'app.UserService' -> { methodName: handler }
  for (const { module: moduleName, factory } of getTransportHandlers('grpc')) {
    for (const { service, public: isPublic = false, handlers } of factory(container, jwt)) {
      const name = service.split('.').pop();
      if (!proto.app[name] || !proto.app[name].service) throw new Error(`modules/${moduleName}: unknown gRPC service "${service}" (not in service.proto)`);
      const impl = implementations.get(service) || {};
      for (const [method, handler] of Object.entries(handlers)) {
        if (impl[method]) throw new Error(`modules/${moduleName}: gRPC method ${service}/${method} is implemented twice`);
        impl[method] = isPublic ? handler : withAuth(handler, jwt, container);
      }
      implementations.set(service, impl);
    }
  }

  // Add services (in service.proto order) and register them in the service registry
  for (const [name, def] of Object.entries(proto.app)) {
    if (!def || !def.service || !implementations.has(`app.${name}`)) continue;
    server.addService(def.service, implementations.get(`app.${name}`));
    serviceRegistry.registerService(`app.${name}`, def, PROTO_PATH);
  }


  // Reflection exposes the full API surface: off in production unless explicitly enabled
  if (!isProduction || process.env.GRPC_REFLECTION === 'true') {
    try {
      const { ReflectionService } = require('@grpc/reflection');

    // Enable server reflection - Correct implementation
      // Create reflection service with the loaded package definition
      const reflection = new ReflectionService(packageDefinition);
      reflection.addToServer(server);

      logger.info('✅ gRPC server reflection enabled successfully');
    } catch (reflectionError) {
      logger.warn({ err: reflectionError }, 'gRPC server reflection setup failed');
      logger.info('💡 You can still test gRPC services using proto files directly');
    }
  }

  // Start server
  const port = process.env.GRPC_PORT || 50051;
  // GRPC_CERT_DIR is the cert folder itself (same meaning as in scripts/dev/test-grpc-server.js and scripts/gen-grpc-certs.sh)
  const certDir = process.env.GRPC_CERT_DIR || path.join(GRPC_DIR, 'certs');

  let serverCredentials;

  try {
    serverCredentials = grpc.ServerCredentials.createSsl(
      fs.readFileSync(path.join(certDir, 'ca.crt')),
      [{ private_key: fs.readFileSync(path.join(certDir, 'server.key')), cert_chain: fs.readFileSync(path.join(certDir, 'server.crt')) }],
      true // Request client certificate
    );

  } catch (error) {
    if (isProduction) {
      // Never fall back to an unauthenticated, unencrypted server in production
      throw new Error(`Failed to load gRPC TLS credentials in production: ${error.message}`);
    }
    logger.error({ err: error }, 'Failed to secure the gRPC server, falling back to insecure')
    serverCredentials = grpc.ServerCredentials.createInsecure();
  }

  return new Promise((resolve, reject) => {
    server.bindAsync(
      `0.0.0.0:${port}`,
      serverCredentials,
      (error, boundPort) => {
        if (error) {
          logger.error({ err: error }, 'Failed to start gRPC server');
          reject(error);
          return;
        }

        server.start();
        logger.info(`✅ gRPC server running on port ${boundPort}`);
        logger.info(`🔍 Available services: app.UserService, app.OrderService, app.AuthService`);
        logger.info(`💡 Test with: grpcurl -plaintext localhost:${boundPort} list`);

        // Print service registry info
        serviceRegistry.printServiceInfo();

        // Export service discovery
        const discoveryPath = path.join(__dirname, '../../../src/docs/grpc-services.json');
        try {
          serviceRegistry.exportServiceDiscovery(discoveryPath);
        } catch (err) {
          logger.warn({ err }, 'Could not export service discovery');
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
        methods: ['GetUser', 'CreateUser', 'DeleteUser', 'UpdateUser', 'ListUsers'],
        description: 'User management service'
      },
      {
        name: 'app.OrderService',
        methods: ['GetOrder', 'CreateOrder', 'CancelOrder', 'StreamOrders', 'OrderUpdates'],
        description: 'Order management service with streaming support'
      },
      {
        name: 'app.AuthService',
        methods: ['Login', 'Register'],
        description: 'Authentication service'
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