const { ValidationError } = require('../utils/errors');

const createAuthMediator = ({ authService, validator }) => {
  return {
    async login(actor, { body } = {}, { jwt } = {}) {
      const { user, refreshToken } = await authService.login(body);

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
    },

    async refreshToken(actor, { body = {} } = {}, { jwt } = {}) {
      const result = await authService.refreshToken(body.refreshToken, jwt);
      return {
        success: true,
        data: result
      };
    },

    async logout(actor, { body = {} } = {}) {
      const result = await authService.logout(actor?.id, body.refreshToken);
      return {
        success: true,
        message: result
      };
    },

    async resetPassword(actor, { body = {} } = {}) {
      const result = await authService.resetPassword(body.token, body.newPassword);
      return {
        success: true,
        message: result
      };
    },

    async requestPasswordReset(actor, { body = {} } = {}) {
      if (!validator.isEmail(body.email)) {
        throw new ValidationError('Invalid email format');
      }

      const result = await authService.requestPasswordReset(body.email);
      return {
        success: true,
        message: result
      };
    }
  };
};

module.exports = { createAuthMediator };
