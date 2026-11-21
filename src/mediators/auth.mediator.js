const { ValidationError } = require('../utils/errors');  // LEGACY: only referenced by the commented-out isEmail check now
const { getAccessTokenExpiresIn } = require('../config/app.config');

const createAuthMediator = ({ authService, validator }) => {
  return {
    async login(actor, { body } = {}, { jwt } = {}) {
      const validated = await validator.validate(body, 'login');
      const { user, refreshToken } = await authService.login(validated);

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
          expiresIn: getAccessTokenExpiresIn()
        }
      };
    },

    async refreshToken(actor, { body = {} } = {}, { jwt } = {}) {
      const validated = await validator.validate(body, 'refreshToken');
      const result = await authService.refreshToken(validated.refreshToken, jwt);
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
      const validated = await validator.validate(body, 'resetPassword');
      const result = await authService.resetPassword(validated.token, validated.newPassword);
      return {
        success: true,
        message: result
      };
    },

    async requestPasswordReset(actor, { body = {} } = {}) {
      // LEGACY: replaced by schema validation below
      // if (!validator.isEmail(body.email)) {
      //   throw new ValidationError('Invalid email format');
      // }
      const validated = await validator.validate(body, 'forgotPassword');

      const result = await authService.requestPasswordReset(validated.email);
      return {
        success: true,
        message: result
      };
    }
  };
};

module.exports = { createAuthMediator };
