const fastify = require('fastify');
const cors = require('@fastify/cors');
const helmet = require('@fastify/helmet');
const jwt = require('@fastify/jwt');
const rateLimit = require('@fastify/rate-limit');
const swagger = require('@fastify/swagger');
const swaggerUi = require('@fastify/swagger-ui');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');

const { logger } = require('../core/logger/logger');
const appConfig = require('../core/config/app');
// LEGACY: const { authHook, addPublicRoutes } = require('../src/hooks/auth.hook'); (now the auth module's public facade)
const { authHook, addPublicRoutes } = require('../modules/auth');
const { errorHook } = require('../core/http/hooks/error');
const { loggingHook, contextHook, performanceHook, onSendHook } = require('../core/http/hooks/logging');
// LEGACY: const { registerAuditHook } = require('../src/hooks/audit.hook'); (now the audit module's public facade)
const { registerAuditHook } = require('../modules/audit');
const { healthRoutes } = require('../core/monitoring/health');
const { metricsPlugin } = require('../core/monitoring/prometheus');
const { associateSerializerAndValidator } = require('../core/validation/schemas');
// LEGACY: const { discoverRoutes, buildSwaggerTags } = require(...) (src routes only; discoverAllRoutes includes them)
const { discoverAllRoutes, buildSwaggerTags } = require('../core/discovery/discovery');
const { getModules } = require('../core/modules/modules');

// TRUST_PROXY: unset/false -> false, 'true' -> true, number -> hop count, otherwise IP/CIDR list
const parseTrustProxy = (value) => {
  if (!value || value === 'false') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) return parseInt(value, 10);
  return value.split(',').map((v) => v.trim()).filter(Boolean);
};

// CORS_ORIGIN: comma-separated list; unset -> disabled in production, open in development
const getCorsOrigin = () => {
  if (process.env.CORS_ORIGIN) {
    return process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
  }
  return process.env.NODE_ENV !== 'production';
};

// HELMET_CSP=false disables the CSP; otherwise helmet's default policy, relaxed only for swagger-ui assets
// (swagger-ui also sends its own CSP on /documentation/*)
const getHelmetOptions = () => {
  if (process.env.HELMET_CSP === 'false') return { contentSecurityPolicy: false };
  return {
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'style-src': ["'self'", "'unsafe-inline'", 'https:'],
        'img-src': ["'self'", 'data:', 'validator.swagger.io'],
      },
    },
  };
};

const createApp = async (container) => {
  const app = fastify({
    loggerInstance: logger,
    // {
    //   logger: {
    //     level: process.env.LOG_LEVEL || 10, // Use environment variable for log level
    //     transport: {
    //       target: 'pino-pretty', // Pretty-print logs in development
    //       options: {
    //         translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l o',
    //         ignore: 'pid,hostname',
    //       },
    //     },
    //   }, // Use Fastify's built-in logger with configuration,
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
    requestIdHeader: 'x-request-id',
    requestIdLogLabel: 'requestId',
    disableRequestLogging: false,
    bodyLimit: 10485760, // 10MB
  });

  // Decorate with custom logger for compatibility with existing code
  app.decorate('customLogger', logger);

  // Register plugins
  await app.register(cors, {
    origin: getCorsOrigin(),
    credentials: true,
  });

  await app.register(helmet, getHelmetOptions());

  // sign/verify options (expiresIn, iss, aud, algorithm) come from app.config so tokens and responses agree
  await app.register(jwt, appConfig.getJwtOptions());

  // Redis is initialised in server.js before createApp; use it for a shared rate-limit store when available
  const { getRedis } = require('../core/config/cache');
  const redisClient = getRedis();
  await app.register(rateLimit, {
    max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
    timeWindow: process.env.RATE_LIMIT_WINDOW || '1 minute',
    ...(redisClient && { redis: redisClient }),
  });

  // Register Swagger and Swagger UI separately (only when features.swagger is on: SWAGGER_ENABLED, default off in production)
  // Routes are discovered by convention: modules/<name>/routes.js (and LEGACY src/edge/http/routes/<name>.routes.js) -> /api/v1/<name>
  // plus modules/<name>/routes.js of the registered modules (manifest prefix; Swagger tag from the manifest meta)
  const routeModules = discoverAllRoutes();
  // LEGACY: const routeModules = discoverRoutes(); (src routes only; discoverRoutes is still exported and used by discoverAllRoutes)
  // Manifest publicRoutes skip auth without editing the hook's central list
  addPublicRoutes(getModules().flatMap((m) => m.publicRoutes));

  if (appConfig.features.swagger) {
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Enterprise API',
        description: 'Enterprise Node.js API documentation',
        version: '1.0.0',
      },
      servers: [
        { url: `http://localhost:${process.env.PORT || '7000'}`, description: 'Development server' },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
      tags: buildSwaggerTags(routeModules),
      // LEGACY: hard-coded tags (now derived from route modules / their meta export)
      // tags: [
      //   { name: 'users', description: 'User operations' },
      //   { name: 'orders', description: 'Order operations' },
      //   { name: 'auth', description: 'Authentication' },
      // ],
      // END LEGACY
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/documentation',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
    staticCSP: true,
    transformStaticCSP: (header) => {
      return header + `; connect-src 'self' http://localhost:${process.env.PORT || '7000'}`;
    },
  });
  }

  // Register custom plugins
  await app.register(metricsPlugin);
  await app.register(healthRoutes);

  // Setup hooks
  app.addHook('onRequest', loggingHook);
  app.addHook('onRequest', contextHook);
  app.addHook('onRequest', performanceHook);
  // onRequest (not preHandler): authenticate before the body is parsed/validated, so unauthenticated
  // callers get 401 rather than validation errors. Runs before any route-level preHandler (requireRole).
  app.addHook('onRequest', authHook);
  app.addHook('onSend', onSendHook);
  app.setErrorHandler(errorHook);

  // Decorate with container
  app.decorate('container', container);

  // Automatic audit trail (onResponse) + audit worker lifecycle; needs the container, so it comes after decorate
  registerAuditHook(app);

  // Setup Socket.io
  const io = new Server(app.server, {
    cors: {
      origin: getCorsOrigin(),
      methods: ['GET', 'POST'],
    },
  });
  io.jwt = app.jwt
  // Setup Redis adapter for Socket.io
  const pubClient = getRedis();
  const subClient = pubClient.duplicate();

  // await Promise.all([pubClient.connect(), subClient.connect()]);

  // Verify Redis clients are ready (no need to call connect())
  // (with a timeout, so boot cannot hang forever when Redis is unreachable)
  const redisTimeout = parseInt(process.env.REDIS_CONNECT_TIMEOUT, 10) || 10000;
  const waitReady = (client, label) => {
    if (client.status === 'ready') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const onReady = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => {
        client.off('ready', onReady);
        reject(new Error(`Redis ${label} client not ready after ${redisTimeout}ms`));
      }, redisTimeout);
      client.once('ready', onReady);
    });
  };
  await Promise.all([waitReady(pubClient, 'pub'), waitReady(subClient, 'sub')]);
  app.addHook('onClose', async () => {
    await subClient.quit().catch(() => {});
    await io.redisSubscriber?.quit().catch(() => {});
    // Stop the notification retry worker / queue consumer
    try { await container.resolve('notificationService').stop?.(); } catch (err) { logger.warn({ err }, 'Notification service stop failed'); }
  });

  io.adapter(createAdapter(pubClient, subClient));

  // Attach Socket.io handlers
  require('../core/transports/socketio/server')(io, container);

  app.decorate('io', io);
  // app.decorate('ajv', ajv);
  associateSerializerAndValidator(app, container.resolve('ajv'), container.resolve('fastJson'));
  // Register routes
  for (const { name, plugin, prefix } of routeModules) {
    await app.register(plugin, { prefix });
    logger.info({ module: name }, `✅ Registered routes for ${name}`);
  }

  // LEGACY: hard-coded route list
  // const routeModules = ['auth', 'users', 'orders'];
  // for (const module of routeModules) {
  //   try {
  //     const routes = require(`./edge/http/routes/${module}.routes`);
  //     await app.register(routes, { prefix: `/api/v1/${module}` });
  //     logger.info({ module }, `✅ Registered routes for ${module}`);
  //   } catch (error) {
  //     // Only ignore a missing route file itself; any other failure must surface
  //     if (error.code === 'MODULE_NOT_FOUND' && error.message.includes(`${module}.routes`)) {
  //       logger.warn({ err: error, module }, 'Route module not found');
  //     } else {
  //       throw error;
  //     }
  //   }
  // }

  // 404 handler
  // END LEGACY
  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: 'Not Found',
      message: 'Route not found',
      statusCode: 404,
    });
  });

  return app;
};

module.exports = { createApp };