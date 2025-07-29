const { logger } = require('../utils/logger');
const { HTTP_STATUS, ERROR_MESSAGES } = require('../utils/constants');


const authHook = async (request, reply) => {
  const errorPayloads = {
    'missingAuth': { status: HTTP_STATUS.UNAUTHORIZED, error: ERROR_MESSAGES.UNAUTHORIZED, message: 'Missing authorization header' },
    'invalidAuth': { status: HTTP_STATUS.UNAUTHORIZED, error: ERROR_MESSAGES.UNAUTHORIZED, message: 'Invalid authorization format' },
    'inactiveUser': { status: HTTP_STATUS.UNAUTHORIZED, error: ERROR_MESSAGES.UNAUTHORIZED, message: 'User not found or account inactve' }
  }

  const action = {
    'error': (type) => {
      const { status, error, message } = errorPayloads[type]
      reply.code(status).send({
        error: error,
        message: message
      })
      return true;
    },
    'success': () => false
  }

  try {
    // Skip auth for public routes
    const publicRoutes = [
      '/health',
      '/metrics',
      '/documentation',
      '/api/v1/auth/verifyOtp',
      '/api/v1/auth/resendOtp',
      '/api/v1/auth/login',
      '/api/v1/auth/register',
      '/api/v1/auth/refresh',
      '/api/v1/auth/forgot-password',
      '/api/v1/auth/reset-password'
    ];

    const isPublicRoute = publicRoutes.some(route =>
      request.url.startsWith(route)
    );

    if (isPublicRoute) {
      return;
    }

    // Check for authorization header
    const authHeader = request.headers.authorization;

    if (action[authHeader ? 'success' : 'error']('missingAuth')) return reply;
    // if (!authHeader) {
    //   return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
    //     error: ERROR_MESSAGES.UNAUTHORIZED,
    //     message: 'Missing authorization header'
    //   });
    // }

    // Extract token
    const [bearer, token] = authHeader.split(' ');

    console.log('token is there ', authHeader, bearer, token)
    if (action[(bearer === 'Bearer' || token) ? 'success' : 'error']('invalidAuth')) return reply;
    // if (bearer !== 'Bearer' || !token) {
    //   return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
    //     error: ERROR_MESSAGES.UNAUTHORIZED,
    //     message: 'Invalid authorization format'
    //   });
    // }

    try {
      // Verify token
      const decoded = await request.server.jwt.verify(token);

      // Check if user still exists and is active
      const userRepository = request.server.container.resolve('userRepository');
      const user = await userRepository.findById(decoded.id);


      if (action[user && user.status === 'active' ? 'success' : 'error']('inactiveUser')) return reply;
      // if (!user) {
      //   return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
      //     error: ERROR_MESSAGES.UNAUTHORIZED,
      //     message: 'User not found'
      //   });
      // }

      // if (user.status !== 'active') {
      //   return reply.code(HTTP_STATUS.FORBIDDEN).send({
      //     error: ERROR_MESSAGES.FORBIDDEN,
      //     message: 'Account is not active'
      //   });
      // }

      // Attach user to request
      request.user = {
        id: user.id,
        email: user.email,
        organizationId: user.organizationId,
        status: user.status
      };

      // Log successful authentication
      logger.debug('User authenticated', {
        userId: user.id,
        role: user.role,
        path: request.url
      });

    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
          error: ERROR_MESSAGES.INVALID_TOKEN,
          message: 'Token has expired'
        });
      }

      if (error.name === 'JsonWebTokenError') {
        return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
          error: ERROR_MESSAGES.INVALID_TOKEN,
          message: 'Invalid token'
        });
      }

      throw error;
    }

  } catch (error) {
    logger.error(`Auth hook error:, ${error}`);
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
      logger.warn('Access denied', {
        userId: request.user.id,
        userRole: request.user.role,
        requiredRoles: allowedRoles,
        path: request.url
      });

      return reply.code(HTTP_STATUS.FORBIDDEN).send({
        error: ERROR_MESSAGES.FORBIDDEN,
        message: 'Insufficient permissions'
      });
    }
  };
};

// Optional auth - doesn't fail if no token, but attaches user if valid
const optionalAuth = async (request, reply) => {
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
      logger.debug('Optional auth token error:', error.message);
    }
  }
};

module.exports = { authHook, requireRole, optionalAuth };