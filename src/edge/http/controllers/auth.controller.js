const { logger } = require('../../../utils/logger');

const authController = {
  async login(request, reply) {
    try {
      const jwt = request.server.jwt

      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.login(request.body, jwt);
      
      reply.send(result);
      
    } catch (error) {
      logger.error({ err: error }, 'Login failed');
      throw error;
    }
  },

  async refreshToken(request, reply) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.refreshToken(request.body.refreshToken, request.server.jwt);
      
      reply.send(result);

    } catch (error) {
      logger.error({ err: error }, 'Token refresh failed');
      throw error;
    }
  },

  async logout(request, reply) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.logout(request.user, request.body?.refreshToken);
      reply.send(result);

    } catch (error) {
      logger.error({ err: error }, 'Logout failed');
      throw error;
    }
  },

  async resetPassword(request, reply) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.resetPassword(request.body);
      reply.send(result);

    } catch (error) {
      logger.error({ err: error }, 'Password reset failed');
      throw error;
    }
  },

  async register(request, reply) {
    try {
      const userMediator = request.server.container.resolve('userMediator');
      const result = await userMediator.createUser(request.body);
      
      reply.code(201).send(result);

    } catch (error) {
      logger.error({ err: error }, 'Register user failed');
      throw error;
    }
  },

  async requestPasswordReset(request, reply) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.requestPasswordReset(request.body);
      reply.send(result);

    } catch (error) {
      logger.error({ err: error }, 'Forgot password failed');
      throw error;
    }
  }
};

module.exports = { authController };
