const { Op } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const queue = require('../../core/config/queue');
const { logger } = require('../../core/logger/logger');
const { ConflictError, NotFoundError, UnauthorizedError } = require('../../core/errors/errors');

// Fields a caller may set on create / self-update. role, status, emailVerified, tokens are never client-controlled.
const CREATE_FIELDS = ['email', 'username', 'password', 'firstName', 'lastName', 'phone', 'address', 'dateOfBirth'];
const UPDATE_FIELDS = ['username', 'firstName', 'lastName', 'phone', 'address', 'dateOfBirth', 'preferences'];
const ADMIN_UPDATE_FIELDS = ['role', 'status'];

const pick = (source = {}, fields) =>
  Object.fromEntries(fields.filter(f => source[f] !== undefined).map(f => [f, source[f]]));

const DELETED_ACCOUNT_MESSAGE = 'An account with this email was deleted; contact support to restore it';

// publishers are injectable so the service can be unit tested without brokers
const createUserService = ({
  userRepository,
  publishToRabbit: rawPublishToRabbit = queue.publishToRabbit,
  publishToKafka: rawPublishToKafka = queue.publishToKafka
}) => {
  // Events are published after the DB write has succeeded, so a broker failure must not fail the request:
  // log it and carry on (same approach as the post-commit steps in order.service).
  const bestEffort = (publish) => async (...args) => {
    try {
      return await publish(...args);
    } catch (err) {
      logger.error({ err, destination: args[0], event: typeof args[1] === 'string' ? args[1] : args[1]?.type }, 'Failed to publish event');
    }
  };
  const publishToRabbit = bestEffort(rawPublishToRabbit);
  const publishToKafka = bestEffort(rawPublishToKafka);

  return {
    async createUser(userData) {
      // Check if user already exists
      const existingEmail = await userRepository.findByEmail(userData.email);
      if (existingEmail) {
        throw new ConflictError('Email already registered');
      }

      const existingUsername = await userRepository.findByUsername(userData.username);
      if (existingUsername) {
        throw new ConflictError('Username already taken');
      }

      // A soft-deleted account still holds its email/username (unique); say so instead of a generic duplicate
      if (await userRepository.findDeletedByEmail(userData.email)) {
        throw new ConflictError(DELETED_ACCOUNT_MESSAGE);
      }
      if (await userRepository.findDeletedByUsername(userData.username)) {
        throw new ConflictError(DELETED_ACCOUNT_MESSAGE);
      }

      // Generate email verification token
      const emailVerificationToken = uuidv4();

      // Create user
      const user = await userRepository.create({
        ...pick(userData, CREATE_FIELDS),
        role: 'user',
        emailVerificationToken
      });

      // Publish events
      await publishToRabbit('events', 'user.created', {
        userId: user.id,
        email: user.email,
        timestamp: new Date()
      });

      await publishToKafka('user-events', {
        type: 'USER_CREATED',
        data: { userId: user.id, email: user.email },
        timestamp: new Date()
      });

      // Send verification email (async)
      await publishToRabbit('events', 'notification.send-email', {
        type: 'email-verification',
        to: user.email,
        data: {
          name: user.firstName,
          verificationLink: `${process.env.APP_URL}/verify-email?token=${emailVerificationToken}`
        }
      });

        // LEGACY (old code): Generate email verification token
        // LEGACY (old code): Create user
        // LEGACY (old code): Publish events
      logger.info(`User created successfully: ${user.id}`);
      return user;
    },

    async getUserById(userId) {
      const user = await userRepository.findById(userId, { skipCache: true });
      if (!user) {
        throw new NotFoundError('User not found');
      }
      return user;
    },

    async getUserByEmail(email) {
      const user = await userRepository.findByEmail(email);
      if (!user) {
        throw new NotFoundError('User not found');
      }
      return user;
    },

    async updateUser(userId, updateData) {
        // Prevent updating sensitive fields directly
      // Whitelist updatable fields (password has its own flow). Whether role/status may be set is decided by the mediator.
      const { email } = updateData;
      const safeData = pick(updateData, [...UPDATE_FIELDS, ...ADMIN_UPDATE_FIELDS]);

      if (safeData.username) {
        const taken = await userRepository.findByUsername(safeData.username);
        if (taken && taken.id !== userId) throw new ConflictError('Username already taken');
      }
      // If email is being updated, require verification
      if (email && email !== (await userRepository.findById(userId))?.email) {
        const taken = await userRepository.findByEmail(email);
        if (taken && taken.id !== userId) throw new ConflictError('Email already registered');
        safeData.email = email;
        safeData.emailVerified = false;
        safeData.emailVerificationToken = uuidv4();
      }
      const user = await userRepository.update(userId, safeData);

      // Publish update event
      await publishToRabbit('events', 'user.updated', {
        userId: user.id,
        changes: Object.keys(safeData),
        timestamp: new Date()
      });

      logger.info(`User updated successfully: ${userId}`);
      return user;
    },

    async deleteUser(userId) {
      // Soft delete
      await userRepository.delete(userId);

      // Publish deletion event
      await publishToRabbit('events', 'user.deleted', {
        userId,
        timestamp: new Date()
      });

      logger.info(`User deleted successfully: ${userId}`);
      return true;
    },

    async restoreUser(userId) {
      // The repository throws NotFoundError (404) when the user is not soft-deleted
      const user = await userRepository.restore(userId);
      await publishToRabbit('events', 'user.restored', { userId, timestamp: new Date() });
      logger.info(`User restored successfully: ${userId}`);
      return user;
    },

    async verifyEmail(userId, token) {
      const user = await userRepository.verifyEmail(userId, token);

      // Publish verification event
      await publishToRabbit('events', 'user.email-verified', {
        userId: user.id,
        timestamp: new Date()
      });

      logger.info(`Email verified for user: ${userId}`);
      return user;
    },

    async requestPasswordReset(email) {
      const user = await userRepository.findByEmail(email);
      if (!user) {
        // Don't reveal if email exists
        return true;
      }

      const resetToken = uuidv4();
      const expires = new Date();
      expires.setHours(expires.getHours() + 1); // 1 hour expiry

      await userRepository.setPasswordResetToken(user.id, resetToken, expires);

      // Send reset email
      await publishToRabbit('events', 'notification.send-email', {
        type: 'password-reset',
        to: user.email,
        data: {
          name: user.firstName,
          resetLink: `${process.env.APP_URL}/reset-password?token=${resetToken}`
        }
      });

      logger.info(`Password reset requested for user: ${user.id}`);
      return true;
    },

    async resetPassword(userId, token, newPassword) {
      const user = await userRepository.resetPassword(userId, token, newPassword);

      // Publish password reset event
      await publishToRabbit('events', 'user.password-reset', {
        userId: user.id,
        timestamp: new Date()
      });

      // Send confirmation email
      await publishToRabbit('events', 'notification.send-email', {
        type: 'password-reset-confirmation',
        to: user.email,
        data: {
          name: user.firstName
        }
      });

      logger.info(`Password reset for user: ${userId}`);
      return user;
    },

    async changePassword(userId, currentPassword, newPassword) {
      const user = await userRepository.findById(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      // Verify current password
      const isValid = await user.comparePassword(currentPassword);
      if (!isValid) {
        throw new UnauthorizedError('Invalid current password');
      }

      // Update password
      await userRepository.update(userId, { password: newPassword });

      // Publish event
      await publishToRabbit('events', 'user.password-changed', {
        userId: user.id,
        timestamp: new Date()
      });

      logger.info(`Password changed for user: ${userId}`);
      return true;
    },

    async listUsers(filters = {}, options = {}) {
      const { page = 1, limit = 20, sort = 'createdAt', order = 'DESC' } = options;

      const result = await userRepository.findAndCountAll(filters, {
        page,
        limit,
        order: [[sort, order]],
        attributes: { exclude: ['password'] }
      });

      return {
        users: result.rows,
        total: result.count,
        page,
        totalPages: Math.ceil(result.count / limit)
      };
    },

    async searchUsers(searchTerm, options = {}) {
      const { page = 1, limit = 20, filters = {} } = options;
      const result = await userRepository.searchUsers(searchTerm, { page, limit, filters });

      return {
        users: result.rows,
        total: result.count,
        page,
        totalPages: Math.ceil(result.count / limit)
      };
    },

    async getUserStatistics() {
      const stats = await userRepository.getUserStatistics();
      return stats;
    },

    async updateUserPreferences(userId, preferences) {
      const user = await userRepository.findById(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      // Merge one level deep so a partial nested object (e.g. notifications) keeps its other keys
      const current = user.preferences || {};
      const updatedPreferences = { ...current };
      for (const [key, value] of Object.entries(preferences || {})) {
        updatedPreferences[key] = (value && typeof value === 'object' && !Array.isArray(value))
          ? { ...(current[key] || {}), ...value }
          : value;
      }

      await userRepository.update(userId, { preferences: updatedPreferences });

      logger.info(`Preferences updated for user: ${userId}`);
      return updatedPreferences;
    },

    async bulkCreateUsers(usersData) {
      // Validate unique emails and usernames
      const emails = usersData.map(u => u.email);
      const usernames = usersData.map(u => u.username);

      if (new Set(emails).size !== emails.length || new Set(usernames).size !== usernames.length) {
        throw new ConflictError('Duplicate emails or usernames in request');
      }

      const existingUsers = await userRepository.findAll({
        [Op.or]: [
          { email: { [Op.in]: emails } },
          { username: { [Op.in]: usernames } }
        ]
      }, { skipCache: true });

        // LEGACY (old code): Add verification tokens
      if (existingUsers.length > 0) {
        throw new ConflictError('Some users already exist');
      }

      // Whitelist fields (role is only reachable here via the admin-gated bulk endpoint) and add verification tokens
      const usersWithTokens = usersData.map(user => ({
        ...pick(user, [...CREATE_FIELDS, 'role']),
        emailVerificationToken: uuidv4()
      }));

      // individualHooks so the beforeCreate hook hashes each password
      const users = await userRepository.bulkCreate(usersWithTokens, { individualHooks: true });

      // Publish bulk creation event
      await publishToKafka('user-events', {
        type: 'USERS_BULK_CREATED',
        data: { count: users.length },
        timestamp: new Date()
      });

      logger.info(`Bulk created ${users.length} users`);
      return users;
    },

    async updateLastLogin(userId) {
      try {
        await userRepository.updateLastLogin(userId)
        logger.info(`User ${userId} last login updated`)
      } catch (error) {
        logger.error({ err: error }, 'Failed to update the last login')
      }
    }
  };
};

module.exports = { createUserService };