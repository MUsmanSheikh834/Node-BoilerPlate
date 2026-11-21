const { logger } = require('../../core/logger/logger');
const { HTTP_STATUS, ERROR_MESSAGES } = require('../../core/constants/constants');
const { UnauthorizedError } = require('../../core/errors/errors');

const PUBLIC_ROUTES = new Set([
  '/health',
  '/health/live',
  '/health/ready',
  '/metrics',
  '/documentation'
  // LEGACY: the five /api/v1/auth/* public URLs (login, register, refresh, forgot-password, reset-password) are now
  // declared by the auth manifest `publicRoutes` (modules/auth/module.js) and merged in by addPublicRoutes().
]);

// Modules add their own public routes (manifest `publicRoutes`) here, so this central list stays untouched.
const addPublicRoutes = (routes = []) => {
  for (const route of routes) PUBLIC_ROUTES.add(route);
};

const authHook = async (request, reply) => {
  try {
    // Skip auth for public routes
    // Skip auth for public routes (exact registered route match, or config.public === true)
    const routeUrl = request.routeOptions?.url;
    const isPublicRoute =
      request.routeOptions?.config?.public === true ||
      (routeUrl !== undefined && (PUBLIC_ROUTES.has(routeUrl) || routeUrl.startsWith('/documentation/')));

    if (isPublicRoute) {
      return;
    }

    // Check for authorization header
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
        error: ERROR_MESSAGES.UNAUTHORIZED,
        message: 'Missing authorization header'
      });
    }

    // Extract token
    const [bearer, token] = authHeader.split(' ');

    if (bearer !== 'Bearer' || !token) {
      return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
        error: ERROR_MESSAGES.UNAUTHORIZED,
        message: 'Invalid authorization format'
      });
    }

    try {
      // Verify token
      const decoded = await request.server.jwt.verify(token);

      // Check if user still exists and is active
      const userRepository = request.server.container.resolve('userRepository');
      const user = await userRepository.findById(decoded.id);

      if (!user) {
        return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
          error: ERROR_MESSAGES.UNAUTHORIZED,
          message: 'User not found'
        });
      }

      if (user.status !== 'active') {
        return reply.code(HTTP_STATUS.FORBIDDEN).send({
          error: ERROR_MESSAGES.FORBIDDEN,
          message: 'Account is not active'
        });
      }

      // Attach user to request
      request.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.status
      };

      // Log successful authentication
      logger.debug({
        userId: user.id,
        role: user.role,
        path: request.url
      }, 'User authenticated');

    } catch (error) {
      // fastify.jwt.verify throws fast-jwt errors (FAST_JWT_*); request.jwtVerify throws FST_JWT_*
      if (error.code && (error.code.startsWith('FAST_JWT_') || error.code.startsWith('FST_JWT_'))) {
        throw new UnauthorizedError(error.message);
      }

      throw error;
    }

  } catch (error) {
    if (error.isOperational) throw error;
    logger.error({ err: error }, 'Auth hook error');
    return reply.code(HTTP_STATUS.INTERNAL_SERVER_ERROR).send({
      error: ERROR_MESSAGES.INTERNAL_ERROR,
      message: 'Authentication error'
    });
  }
};

// Role-based access control decorator
const requireRole = (...allowedRoles) => {
  return async (request, reply) => {
    if (!request.user) {
      return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
        error: ERROR_MESSAGES.UNAUTHORIZED,
        message: 'Authentication required'
      });
    }

    if (!allowedRoles.includes(request.user.role)) {
      logger.warn({
        userId: request.user.id,
        userRole: request.user.role,
        requiredRoles: allowedRoles,
        path: request.url
      }, 'Access denied');

      return reply.code(HTTP_STATUS.FORBIDDEN).send({
        error: ERROR_MESSAGES.FORBIDDEN,
        message: 'Insufficient permissions'
      });
    }
  };
};

// Optional auth - doesn't fail if no token, but attaches user if valid
const optionalAuth = async (request, _reply) => {
  const authHeader = request.headers.authorization;

  if (!authHeader) {
    return;
  }

  const [bearer, token] = authHeader.split(' ');

  if (bearer === 'Bearer' && token) {
    try {
      const decoded = await request.server.jwt.verify(token);
      const userRepository = request.server.container.resolve('userRepository');
      const user = await userRepository.findById(decoded.id);

      if (user && user.status === 'active') {
        request.user = {
          id: user.id,
          email: user.email,
          role: user.role,
          status: user.status
        };
      }
    } catch (error) {
      // Ignore token errors for optional auth
      logger.debug({ err: error }, 'Optional auth token error');
    }
  }
};

module.exports = { authHook, requireRole, optionalAuth, addPublicRoutes };