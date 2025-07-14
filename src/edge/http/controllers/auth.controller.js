const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const { logger } = require('../../../utils/logger');
const { publishToRabbit } = require('../../../config/queue.config');

const authController = {
  async login(server, credentials) {

    const container = server.container;

    try {
      const { email, password } = credentials;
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
      const accessToken = await server.jwt.sign({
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

      // Publish login event
      await publishToRabbit('events', 'user.login', {
        userId: user.id,
        timestamp: new Date(),
        ip: container.request?.ip
      });

      logger.info(`User logged in: ${user.id}`);

      return {
        success: true,
        data: {
          user: user.toJSON(),
          accessToken,
          refreshToken,
          expiresIn: 604800 // 7 days
        }
      };

    } catch (error) {
      logger.error('Login failed:', error);
      throw error;
    }
  },

  async refreshToken(container, data) {
    try {
      const { refreshToken } = data;
      const { userRepository } = container;

      // Get refresh token data
      const tokenData = await container.cache.get(`refresh_token:${refreshToken}`);

      if (!tokenData) {
        throw new Error('Invalid refresh token');
      }

      // Get user
      const user = await userRepository.findById(tokenData.userId);

      if (!user || user.status !== 'active') {
        throw new Error('User not found or inactive');
      }

      // Generate new access token
      const accessToken = await container.jwt.sign({
        id: user.id,
        email: user.email,
        role: user.role
      });

      // Generate new refresh token
      const newRefreshToken = uuidv4();

      // Delete old refresh token
      await container.cache.delete(`refresh_token:${refreshToken}`);

      // Store new refresh token
      await container.cache.set(
        `refresh_token:${newRefreshToken}`,
        { userId: user.id },
        30 * 24 * 60 * 60
      );

      return {
        success: true,
        data: {
          accessToken,
          refreshToken: newRefreshToken,
          expiresIn: 604800
        }
      };

    } catch (error) {
      logger.error('Token refresh failed:', error);
      throw error;
    }
  },

  async logout(container, user) {
    try {
      if (user) {
        // Publish logout event
        await publishToRabbit('events', 'user.logout', {
          userId: user.id,
          timestamp: new Date()
        });

        logger.info(`User logged out: ${user.id}`);
      }

      return {
        success: true,
        message: 'Logged out successfully'
      };

    } catch (error) {
      logger.error('Logout failed:', error);
      throw error;
    }
  },

  async resetPassword(container, data) {
    try {
      const { token, newPassword } = data;
      const { userRepository } = container;

      // Find user by reset token
      const users = await userRepository.findAll({
        passwordResetToken: token
      });

      if (users.length === 0) {
        throw new Error('Invalid or expired reset token');
      }

      const user = users[0];

      // Check if token is expired
      if (user.passwordResetExpires < new Date()) {
        throw new Error('Reset token has expired');
      }

      // Update password
      await userRepository.update(user.id, {
        password: newPassword,
        passwordResetToken: null,
        passwordResetExpires: null
      });

      // Publish password reset event
      await publishToRabbit('events', 'user.password-reset', {
        userId: user.id,
        timestamp: new Date()
      });

      logger.info(`Password reset for user: ${user.id}`);

      return {
        success: true,
        message: 'Password reset successfully'
      };

    } catch (error) {
      logger.error(`Password reset failed: ${error}`);
      throw error;
    }
  },
  async register(request) {
    try {
      const validator = request.server.container.resolve('userValidator')
      const validatedData = await validator.validate(request.body, 'userCreate');
      const userMediator = request.server.container.resolve('userMediator');
      const result = await userMediator.createUser(validatedData);
      return result;
    } catch (error) {
      logger.error(`Register user failed: ${error}`);
      throw error;
    }
  }
};

module.exports = { authController };