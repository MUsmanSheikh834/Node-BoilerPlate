const { logger } = require('../utils/logger');
const { ValidationError } = require('../utils/errors');

const createAuthMediator = ({ authService, validator }) => {
  return {
    async login(validatedData, jwt) {
      try {
        const { user, refreshToken } = await authService.login(validatedData);

        const accessToken = await jwt.sign({
          id: user.id,
          email: user.email,
          role: user.role
        });


        return {
          success: true,
          data: {
            user: user,
            accessToken,
            refreshToken,
            expiresIn: 604800
          }
        };
      } catch (error) {
        logger.error('Auth login failed:', error);
        throw error;
      }
    },

    async refreshToken(refreshToken, jwt) {
      try {
        const result = await authService.refreshToken(refreshToken, jwt);
        return {
          success: true,
          data: result
        };
      } catch (error) {
        logger.error('Auth token refresh failed:', error);
        throw error;
      }
    },

    async logout(user, refreshToken) {
      try {
        const result = await authService.logout(user?.id, refreshToken);
        return {
          success: true,
          message: result
        };
      } catch (error) {
        logger.error('Auth logout failed:', error);
        throw error;
      }
    },

    async resetPassword({ token, newPassword }) {
      try {
        const result = await authService.resetPassword(token, newPassword);
        return {
          success: true,
          message: result
        };
      } catch (error) {
        logger.error('Auth reset password failed:', error);
        throw error;
      }
    },

    async requestPasswordReset(data) {
      try {
        if (!validator.isEmail(data.email)) {
          throw new ValidationError('Invalid email format');
        }

        const result = await authService.requestPasswordReset(data.email);
        return {
          success: true,
          message: result
        };
      } catch (error) {
        logger.error('Auth request password reset failed:', error);
        throw error;
      }
    }
  };
};

module.exports = { createAuthMediator };
