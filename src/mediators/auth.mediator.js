// @ts-check
/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').MediatorContext} MediatorContext */
/** @typedef {import('../../types/contracts').Envelope} Envelope */
const { ValidationError } = require('../utils/errors');  // LEGACY: only referenced by the commented-out isEmail check now
const { getAccessTokenExpiresIn } = require('../config/app.config');

/** @param {{ authService: any, validator: any }} deps */
const createAuthMediator = ({ authService, validator }) => {
  return {
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @param {MediatorContext} [ctx]
     * @returns {Promise<Envelope>}
     */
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

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @param {MediatorContext} [ctx]
     * @returns {Promise<Envelope>}
     */
    async refreshToken(actor, { body = {} } = {}, { jwt } = {}) {
      const validated = await validator.validate(body, 'refreshToken');
      const result = await authService.refreshToken(validated.refreshToken, jwt);
      return {
        success: true,
        data: result
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async logout(actor, { body = {} } = {}) {
      const result = await authService.logout(actor?.id, body.refreshToken);
      return {
        success: true,
        message: result
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async resetPassword(actor, { body = {} } = {}) {
      const validated = await validator.validate(body, 'resetPassword');
      const result = await authService.resetPassword(validated.token, validated.newPassword);
      return {
        success: true,
        message: result
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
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
