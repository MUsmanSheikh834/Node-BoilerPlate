const { logger } = require('../utils/logger');
const { ForbiddenError, ValidationError, UnauthorizedError } = require('../utils/errors');

const createUserMediator = ({ userService, validator }) => {
  return {
    async createUser(validatedData) {
      try {
        // Validate request

        // Call service
        const user = await userService.createUser(validatedData);

        // Format response
        return {
          success: true,
          data: user,
          message: 'User created successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'User creation failed');
        throw error;
      }
    },

    async getUserByEmail(email){
      try {
        const user = await userService.getUserByEmail(email);

        // Format response
        return {
          success: true,
          data: user
        };
      } catch (error) {
        logger.error({ err: error }, 'Get user failed');
        throw error;
      }
    },

    async getUser(userId) {
      try {

        // Call service
        const user = await userService.getUserById(userId);

        // Format response
        return {
          success: true,
          data: user
        };

      } catch (error) {
        logger.error({ err: error }, 'Get user failed');
        throw error;
      }
    },

    async updateUser(userId, validatedData, options) {
      try {

        // Call service
        const user = await userService.updateUser(userId, validatedData, options);

        // Format response
        return {
          success: true,
          data: user,
          user
        };

      } catch (error) {
        logger.error({ err: error }, 'User update failed');
        throw error;
      }
    },

    async deleteUser(userId) {
      try {

        // Call service
        await userService.deleteUser(userId);

        // Format response
        return {
          success: true,
          message: 'User deleted successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'User deletion failed');
        throw error;
      }
    },

    async listUsers(metaData) {
      try {
        const { page, limit, search, filters } = metaData;

        // Call service
        let result;
        if (search) {
          result = await userService.searchUsers(search, { page, limit, filters });
        } else {
          result = await userService.listUsers(filters, { page, limit });
        }

        // Format response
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

      } catch (error) {
        logger.error({ err: error }, 'List users failed');
        throw error;
      }
    },

    async verifyEmail(request) {
      try {
        const { token } = request.query;
        const userId = request.user?.id;

        if (!token) {
          throw new ValidationError('Verification token is required');
        }

        // Call service
        const user = await userService.verifyEmail(userId, token);

        // Format response
        return {
          success: true,
          data: user,
          message: 'Email verified successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Email verification failed');
        throw error;
      }
    },

    async requestPasswordReset(request) {
      try {
        const { email } = request.body;

        // Validate email
        if (!validator.isEmail(email)) {
          throw new ValidationError('Invalid email format');
        }

        // Call service
        await userService.requestPasswordReset(email);

        // Format response (don't reveal if email exists)
        return {
          success: true,
          message: 'If the email exists, a reset link has been sent'
        };

      } catch (error) {
        logger.error({ err: error }, 'Password reset request failed');
        throw error;
      }
    },

    async resetPassword(request) {
      try {
        const { token, newPassword } = request.body;
        const userId = request.user?.id;

        // Validate password
        const validatedPassword = await validator.validate(
          { password: newPassword },
          'passwordReset'
        );

        // Call service
        await userService.resetPassword(userId, token, validatedPassword.password);

        // Format response
        return {
          success: true,
          message: 'Password reset successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Password reset failed');
        throw error;
      }
    },

    async changePassword(request) {
      try {
        const { newPassword } = request.body;
        const userId = request.user?.id;

        // Validate passwords
        // confirmPassword is optional on the route; default it to newPassword
        const validatedData = await validator.validate(
          { ...request.body, confirmPassword: request.body.confirmPassword ?? newPassword },
          'passwordChange'
        );

        // Call service
        await userService.changePassword(
          userId,
          validatedData.currentPassword,
          validatedData.newPassword
        );

        // Format response
        return {
          success: true,
          message: 'Password changed successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Password change failed');
        throw error;
      }
    },

    async getUserProfile(request) {
      try {
        const userId = request.user?.id;

        // Call service
        if (userId) {
          const user = await userService.getUserById(userId);
          // Format response with additional profile data
          return {
            success: true,
            data: {
              ...user.toJSON(),
              completionPercentage: this.calculateProfileCompletion(user)
            }
          };
        }
        else throw new UnauthorizedError('Request not associated with any user, missing user id')

      } catch (error) {
        logger.error({ err: error }, 'Get user profile failed');
        throw error;
      }
    },

    async updateUserPreferences(request) {
      try {
        const userId = request.user?.id;
        const { preferences } = request.body;

        // Validate preferences
        const validatedPreferences = await validator.validate(
          { preferences },
          'userPreferences'
        );

        // Call service
        const updatedPreferences = await userService.updateUserPreferences(
          userId,
          validatedPreferences.preferences
        );

        // Format response
        return {
          success: true,
          data: updatedPreferences,
          message: 'Preferences updated successfully'
        };

      } catch (error) {
        logger.error({ err: error }, 'Update preferences failed');
        throw error;
      }
    },

    async getUserStatistics(request) {
      try {
        // Check admin authorization
        if (request.user?.role !== 'admin') {
          throw new ForbiddenError('Unauthorized access');
        }

        // Call service
        const stats = await userService.getUserStatistics();

        // Format response
        return {
          success: true,
          data: stats
        };

      } catch (error) {
        logger.error({ err: error }, 'Get user statistics failed');
        throw error;
      }
    },

    async bulkCreateUsers(request) {
      try {
        // Check admin authorization
        if (request.user?.role !== 'admin') {
          throw new ForbiddenError('Unauthorized access');
        }

        const { users } = request.body;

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

        // Format response
        return {
          success: true,
          data: createdUsers,
          message: `Successfully created ${createdUsers.length} users`
        };

      } catch (error) {
        logger.error({ err: error }, 'Bulk user creation failed');
        throw error;
      }
    },

    async exportUsers(request) {
      try {
        // Check admin authorization
        if (request.user?.role !== 'admin') {
          throw new ForbiddenError('Unauthorized access');
        }

        const { format = 'json', status, role } = request.query;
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

      } catch (error) {
        logger.error({ err: error }, 'User export failed');
        throw error;
      }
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