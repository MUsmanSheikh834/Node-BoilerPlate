// @ts-check
/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').MediatorContext} MediatorContext */
/** @typedef {import('../../types/contracts').Envelope} Envelope */
// LEGACY: unused (ValidationError only referenced by the commented-out isEmail check)
// const { ValidationError } = require('../../core/errors/errors');  // LEGACY: only referenced by the commented-out isEmail check now
const { getAccessTokenExpiresIn } = require('../../core/config/app');

/** @param {{ authService: any, validator: any, auditService?: any }} deps */
const createAuthMediator = ({ authService, validator, auditService = { record: () => {} } }) => {
  return {
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @param {MediatorContext} [ctx]
     * @returns {Promise<Envelope>}
     */
    async login(actor, { body } = {}, { jwt } = {}) {
      const validated = await validator.validate(body, 'login');
      // LEGACY: const { user, refreshToken } = await authService.login(validated); (now wrapped to audit failed logins)
      let user, refreshToken;
      try {
        ({ user, refreshToken } = await authService.login(validated));
      } catch (error) {
        // Never log the password; the attempted email is enough to spot brute force
        auditService.record({
          actor: { id: null, type: 'user' },
          action: 'auth.login_failed',
          resourceType: 'user',
          outcome: 'failure',
          metadata: { email: validated.email, reason: error?.message }
        });
        throw error;
      }
      auditService.record({
        actor: { id: user.id, role: user.role, type: 'user' },
        action: 'auth.login',
        resourceType: 'user',
        resourceId: user.id
      });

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
      auditService.record({
        actor: { id: actor?.id ?? null, role: actor?.role, type: 'user' },
        action: 'auth.logout',
        resourceType: 'user',
        resourceId: actor?.id
      });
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
      // The token identifies the user but the service does not return the id; never record token or password
      auditService.record({
        actor: { id: actor?.id ?? null, type: 'user' },
        action: 'auth.password_reset',
        resourceType: 'user',
        metadata: { changed: true }
      });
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
