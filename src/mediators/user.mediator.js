const { ForbiddenError, UnauthorizedError, ValidationError } = require('../utils/errors');

const isAdmin = (actor) => actor?.role === 'admin';

// Transport-agnostic use-case layer: method(actor, { params, query, body }, ctx).
// Authorization (self / role checks) lives here; the service keeps business invariants only.
const createUserMediator = ({ userService, validator }) => {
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
    async createUser(actor, { body } = {}) {
      // Public registration (no actor) or an admin creating an account
      if (actor && !isAdmin(actor)) {
        throw new ForbiddenError('Unauthorized to create users');
      }
      const validatedData = await validator.validate(body, 'userCreate');

      const user = await userService.createUser(validatedData);

      return {
        success: true,
        data: user,
        message: 'User created successfully'
      };
    },

    async getUserByEmail(actor, { params: { email } = {} } = {}) {
      const user = await userService.getUserByEmail(email);
      requireSelfOrAdmin(actor, user.id, 'Unauthorized access to user');

      return {
        success: true,
        data: user
      };
    },

    async getUser(actor, { params: { userId } = {} } = {}) {
      requireSelfOrAdmin(actor, userId, 'Unauthorized access to user');

      const user = await userService.getUserById(userId);

      return {
        success: true,
        data: user
      };
    },

    async updateUser(actor, { params: { userId } = {}, body = {} } = {}) {
      requireSelfOrAdmin(actor, userId, 'Unauthorized to update this user');

      // role/status are admin-only
      const admin = isAdmin(actor);
      const validatedData = await validator.validate(body, admin ? 'userAdminUpdate' : 'userUpdate');
      if (!admin) {
        delete validatedData.role;
        delete validatedData.status;
      }

      const user = await userService.updateUser(userId, validatedData);

      return {
        success: true,
        data: user,
        user
      };
    },

    async deleteUser(actor, { params: { userId } = {} } = {}) {
      requireSelfOrAdmin(actor, userId, 'Unauthorized to delete this user');

      await userService.deleteUser(userId);

      return {
        success: true,
        message: 'User deleted successfully'
      };
    },

    async listUsers(actor, { query = {} } = {}) {
      requireAdmin(actor);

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
      };
    },

    async verifyEmail(actor, { query = {} } = {}) {
      const { token } = query;

      if (!token) {
        throw new ValidationError('Verification token is required');
      }

      const user = await userService.verifyEmail(actor?.id, token);

      return {
        success: true,
        data: user,
        message: 'Email verified successfully'
      };
    },

    async requestPasswordReset(actor, { body = {} } = {}) {
      const { email } = body;

      if (!validator.isEmail(email)) {
        throw new ValidationError('Invalid email format');
      }

      await userService.requestPasswordReset(email);

      // Don't reveal if the email exists
      return {
        success: true,
        message: 'If the email exists, a reset link has been sent'
      };
    },

    async resetPassword(actor, { body = {} } = {}) {
      const { token, newPassword } = body;

      const validatedPassword = await validator.validate(
        { password: newPassword },
        'passwordReset'
      );

      await userService.resetPassword(actor?.id, token, validatedPassword.password);

      return {
        success: true,
        message: 'Password reset successfully'
      };
    },

    async changePassword(actor, { body = {} } = {}) {
      requireActor(actor);
      const { newPassword } = body;

      // confirmPassword is optional on the route; default it to newPassword
      const validatedData = await validator.validate(
        { ...body, confirmPassword: body.confirmPassword ?? newPassword },
        'passwordChange'
      );

      await userService.changePassword(
        actor.id,
        validatedData.currentPassword,
        validatedData.newPassword
      );

      return {
        success: true,
        message: 'Password changed successfully'
      };
    },

    async getUserProfile(actor) {
      requireActor(actor);

      const user = await userService.getUserById(actor.id);
      return {
        success: true,
        data: {
          ...user.toJSON(),
          completionPercentage: this.calculateProfileCompletion(user)
        }
      };
    },

    async updateUserPreferences(actor, { body = {} } = {}) {
      requireActor(actor);
      const { preferences } = body;

      const validatedPreferences = await validator.validate(
        { preferences },
        'userPreferences'
      );

      const updatedPreferences = await userService.updateUserPreferences(
        actor.id,
        validatedPreferences.preferences
      );

      return {
        success: true,
        data: updatedPreferences,
        message: 'Preferences updated successfully'
      };
    },

    async getUserStatistics(actor) {
      requireAdmin(actor);

      const stats = await userService.getUserStatistics();

      return {
        success: true,
        data: stats
      };
    },

    async bulkCreateUsers(actor, { body = {} } = {}) {
      requireAdmin(actor);

      const { users } = body;

      const validatedUsers = await Promise.all(
        users.map(async ({ role, ...rest }) => ({
          ...(await validator.validate(rest, 'userCreate')),
          // role is admin-only (this path is admin-gated) and enum-checked by the route schema
          ...(role && { role })
        }))
      );

      const createdUsers = await userService.bulkCreateUsers(validatedUsers);

      return {
        success: true,
        data: createdUsers,
        message: `Successfully created ${createdUsers.length} users`
      };
    },

    async exportUsers(actor, { query = {} } = {}) {
      requireAdmin(actor);

      const { format = 'json', status, role } = query;
      const filters = {};
      if (status) filters.status = status;
      if (role) filters.role = role;

      const users = await userService.listUsers(filters, { limit: 10000 });

      let exportData;
      switch (format) {
        case 'csv':
          exportData = this.convertToCSV(users.users);
          break;
        case 'json':
        default:
          exportData = users.users;
      }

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