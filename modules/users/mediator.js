// @ts-check
/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
/** @typedef {import('../../types/contracts').MediatorContext} MediatorContext */
/** @typedef {import('../../types/contracts').Envelope} Envelope */
const { ForbiddenError, UnauthorizedError, ValidationError } = require('../../core/errors/errors');

const isAdmin = (actor) => actor?.role === 'admin';

// Transport-agnostic use-case layer: method(actor, { params, query, body }, ctx).
// Authorization (self / role checks) lives here; the service keeps business invariants only.
/** @param {{ userService: any, validator: any, auditService?: any }} deps */
const createUserMediator = ({ userService, validator, auditService = { record: () => {} } }) => {
  // Domain audit event (synchronous, never throws, not awaited). Never pass passwords or tokens in before/after/metadata.
  const audit = (actor, action, userId, extra = {}) => auditService.record({
    actor: { id: actor?.id ?? null, role: actor?.role, type: 'user' },
    action,
    resourceType: 'user',
    resourceId: userId,
    ...extra
  });

  const requireAdmin = (actor, message = 'Unauthorized access') => {
    if (!isAdmin(actor)) throw new ForbiddenError(message);
  };

  const requireSelfOrAdmin = (actor, userId, message) => {
    if (!isAdmin(actor) && !(actor && actor.id === userId)) throw new ForbiddenError(message);
  };

  const requireActor = (actor) => {
    if (!actor?.id) throw new UnauthorizedError('Request not associated with any user, missing user id');
    return actor;
  };

  return {
        // LEGACY (old code): Validate request
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async createUser(actor, { body } = {}) {
      // Public registration (no actor) or an admin creating an account
      if (actor && !isAdmin(actor)) {
        throw new ForbiddenError('Unauthorized to create users');
      }
      const validatedData = await validator.validate(body, 'userCreate');

        // Call service
      const user = await userService.createUser(validatedData);

        // Format response
      return {
        success: true,
        data: user,
        message: 'User created successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getUserByEmail(actor, { params: { email } = {} } = {}) {
      const user = await userService.getUserByEmail(email);
      requireSelfOrAdmin(actor, user.id, 'Unauthorized access to user');

        // Format response
      return {
        success: true,
        data: user
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async getUser(actor, { params: { userId } = {} } = {}) {
      requireSelfOrAdmin(actor, userId, 'Unauthorized access to user');

        // Call service
      const user = await userService.getUserById(userId);

        // Format response
      return {
        success: true,
        data: user
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async updateUser(actor, { params: { userId } = {}, body = {} } = {}) {
      requireSelfOrAdmin(actor, userId, 'Unauthorized to update this user');

        // LEGACY (old code): Call service
      // role/status are admin-only
      const admin = isAdmin(actor);
      const validatedData = await validator.validate(body, admin ? 'userAdminUpdate' : 'userUpdate');
      if (!admin) {
        delete validatedData.role;
        delete validatedData.status;
      }

        // LEGACY (old code): Format response
      // Previous values for the audit trail (best effort), only the non-secret fields we report on
      const before = await userService.getUserById(userId).catch(() => null);
      const user = await userService.updateUser(userId, validatedData);
      const pick = (u) => ({ role: u?.role, status: u?.status });
      const changedFields = Object.keys(validatedData).filter(k => k !== 'password');
      audit(actor, 'user.update', userId, { metadata: { fields: changedFields } });
      if (before && validatedData.role !== undefined && before.role !== user?.role) {
        audit(actor, 'user.role_change', userId, { before: { role: pick(before).role }, after: { role: pick(user).role } });
      }
      if (before && validatedData.status !== undefined && before.status !== user?.status) {
        audit(actor, 'user.status_change', userId, { before: { status: pick(before).status }, after: { status: pick(user).status } });
      }

      return {
        success: true,
        data: user,
        user
      };
    },

    /**
     * Admin-only: restores a soft-deleted user (404 if the user is not deleted).
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async restoreUser(actor, { params: { userId } = {} } = {}) {
      requireAdmin(actor, 'Only admins can restore users');
      const user = await userService.restoreUser(userId);
      audit(actor, 'user.restore', userId);
      return { success: true, data: user, message: 'User restored successfully' };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async deleteUser(actor, { params: { userId } = {} } = {}) {
      requireSelfOrAdmin(actor, userId, 'Unauthorized to delete this user');

        // Call service
      await userService.deleteUser(userId);
      audit(actor, 'user.delete', userId);

        // Format response
      return {
        success: true,
        message: 'User deleted successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async listUsers(actor, { query = {} } = {}) {
      requireAdmin(actor);

        // LEGACY (old code): Call service
      const { page = 1, limit = 20, status, role, search } = query;
      const filters = {};
      if (status) filters.status = status;
      if (role) filters.role = role;

      let result;
      if (search) {
        result = await userService.searchUsers(search, { page, limit, filters });
      } else {
        result = await userService.listUsers(filters, { page, limit });
      }

      return {
        success: true,
        data: result.users,
        pagination: {
          page: result.page,
          limit,
          total: result.total,
          totalPages: result.totalPages
        }
        // LEGACY (old code): Format response
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async verifyEmail(actor, { query = {} } = {}) {
      const { token } = query;

      if (!token) {
        throw new ValidationError('Verification token is required');
      }

        // Call service
      const user = await userService.verifyEmail(actor?.id, token);

        // Format response
      return {
        success: true,
        data: user,
        message: 'Email verified successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async requestPasswordReset(actor, { body = {} } = {}) {
      const { email } = body;

        // Validate email
      if (!validator.isEmail(email)) {
        throw new ValidationError('Invalid email format');
      }

        // Call service
      await userService.requestPasswordReset(email);

        // Format response (don't reveal if email exists)
      // Don't reveal if the email exists
      return {
        success: true,
        message: 'If the email exists, a reset link has been sent'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async resetPassword(actor, { body = {} } = {}) {
      const { token, newPassword } = body;

        // Validate password
      const validatedPassword = await validator.validate(
        { password: newPassword },
        'passwordReset'
      );

        // Call service
      await userService.resetPassword(actor?.id, token, validatedPassword.password);

        // Format response
      return {
        success: true,
        message: 'Password reset successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async changePassword(actor, { body = {} } = {}) {
      requireActor(actor);
      const { newPassword } = body;

        // Validate passwords
      // confirmPassword is optional on the route; default it to newPassword
      const validatedData = await validator.validate(
        { ...body, confirmPassword: body.confirmPassword ?? newPassword },
        'passwordChange'
      );

        // Call service
      await userService.changePassword(
        actor.id,
        validatedData.currentPassword,
        validatedData.newPassword
      );
      audit(actor, 'user.password_change', actor.id, { metadata: { changed: true } });

        // Format response
      return {
        success: true,
        message: 'Password changed successfully'
      };
    },

    /**
     * @param {Actor} actor
     * @returns {Promise<Envelope>}
     */
    async getUserProfile(actor) {
      requireActor(actor);

        // Call service
          // Format response with additional profile data
      const user = await userService.getUserById(actor.id);
      return {
        success: true,
        data: {
          ...user.toJSON(),
          completionPercentage: this.calculateProfileCompletion(user)
        }
      };
    },

    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async updateUserPreferences(actor, { body = {} } = {}) {
      requireActor(actor);
      const { preferences } = body;

        // Validate preferences
      const validatedPreferences = await validator.validate(
        { preferences },
        'userPreferences'
      );

        // Call service
      const updatedPreferences = await userService.updateUserPreferences(
        actor.id,
        validatedPreferences.preferences
      );

        // Format response
      return {
        success: true,
        data: updatedPreferences,
        message: 'Preferences updated successfully'
      };
    },

        // LEGACY (old code): Check admin authorization
    /**
     * @param {Actor} actor
     * @returns {Promise<Envelope>}
     */
    async getUserStatistics(actor) {
      requireAdmin(actor);

        // Call service
      const stats = await userService.getUserStatistics();

        // Format response
      return {
        success: true,
        data: stats
      };
    },

        // LEGACY (old code): Check admin authorization
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async bulkCreateUsers(actor, { body = {} } = {}) {
      requireAdmin(actor);

      const { users } = body;

        // Validate bulk data
      const validatedUsers = await Promise.all(
        users.map(async ({ role, ...rest }) => ({
          ...(await validator.validate(rest, 'userCreate')),
          // role is admin-only (this path is admin-gated) and enum-checked by the route schema
          ...(role && { role })
        }))
      );

        // Call service
      const createdUsers = await userService.bulkCreateUsers(validatedUsers);
      audit(actor, 'user.bulk_create', undefined, { metadata: { count: createdUsers.length } });

        // Format response
      return {
        success: true,
        data: createdUsers,
        message: `Successfully created ${createdUsers.length} users`
      };
    },

        // LEGACY (old code): Check admin authorization
    /**
     * @param {Actor} actor
     * @param {MediatorInput} [input]
     * @returns {Promise<Envelope>}
     */
    async exportUsers(actor, { query = {} } = {}) {
      requireAdmin(actor);

      const { format = 'json', status, role } = query;
      const filters = {};
      if (status) filters.status = status;
      if (role) filters.role = role;

        // Call service
      const users = await userService.listUsers(filters, { limit: 10000 });

        // Format data based on requested format
      let exportData;
      switch (format) {
        case 'csv':
          exportData = this.convertToCSV(users.users);
          break;
        case 'json':
        default:
          exportData = users.users;
      }

        // Format response
      return {
        success: true,
        data: exportData,
        format,
        count: users.users.length
      };
    },

    // Helper methods
    calculateProfileCompletion(user) {
      const requiredFields = [
        'email',
        'firstName',
        'lastName',
        'emailVerified'
      ];

      const optionalFields = [
        'phone',
        'address',
        'dateOfBirth',
        'preferences'
      ];

      let completed = 0;
      let total = requiredFields.length + optionalFields.length;

      // Check required fields
      requiredFields.forEach(field => {
        if (user[field]) completed++;
      });

      // Check optional fields
      optionalFields.forEach(field => {
        if (user[field] && (typeof user[field] !== 'object' || Object.keys(user[field]).length > 0)) {
          completed++;
        }
      });

      return Math.round((completed / total) * 100);
    },

    convertToCSV(users) {
      if (users.length === 0) return '';

      const headers = ['id', 'email', 'username', 'firstName', 'lastName', 'role', 'status', 'createdAt'];
      // Quote every field (escape quotes) and neutralise spreadsheet formula injection
      const escape = (value) => {
        let str = value instanceof Date ? value.toISOString() : String(value ?? '');
        if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
        return `"${str.replace(/"/g, '""')}"`;
      };
      const rows = users.map(user =>
        headers.map(header => escape(user[header])).join(',')
      );

      return [headers.join(','), ...rows].join('\n');
    }
  };
};

module.exports = { createUserMediator };