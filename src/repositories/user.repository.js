const { User } = require('../models');
const { createBaseRepository } = require('./index');
const { cache } = require('../config/cache.config');
const { logger } = require('../utils/logger');

const createUserRepository = container => {
  const { models, database } = container.resolveAll();
  const { masterModels, replicaModels } = models;
  const User = replicaModels.User
  const baseRepository = createBaseRepository(User, database.getDatabase);
  return {
    ...baseRepository,
    async addDevice(data) {
      logger.info("user.repository: addDevice started")
      const userDevice = replicaModels.UserDevice;
      try {
        const result = await userDevice.create(data);
        logger.info("user.repository: addDevice ended")
        return result;
      } catch (error) {
        // Sequelize unique constraint error
        if (
          error.name === 'SequelizeUniqueConstraintError' &&
          error.errors &&
          error.errors.some(e => e.path === 'userId' || e.path === 'deviceId')
        ) {
          logger.warn("user.repository: device already registered")
          throw new Error('device already registered');
        }
        throw error;
      }
    },

    async findUserDevice(data) {
      logger.info("user.repository: findUserDevice started")
      const userDevice = replicaModels.UserDevice;
      const where = {};
      ['userId', 'deviceId', 'platform'].forEach(field => {
        if (data[field]) where[field] = data[field];
      })
      const result = await userDevice.findAll({
        where
      });
      logger.debug('Found ' + result.length + ' device')
      logger.info("user.repository: findUserDevice ended")
      return result;
    },

    async updateDevice(data) {
      logger.info("user.repository: updateDevice started")
      const userDevice = replicaModels.UserDevice;
      try {
        const [updatedRowsCount, updatedRows] = await userDevice.update(
          { fcmToken: data.fcmToken },
          {
            where: {
              userId: data.userId,
              deviceId: data.deviceId,
              platform: data.platform
            },
            returning: true
          }
        );

        if (updatedRowsCount === 0) {
          logger.warn("user.repository: device not found")
          throw new Error('device not found');
        }

        logger.info("user.repository: updateDevice ended")
        return updatedRows[0];
      } catch (error) {
        if (error.message === 'device not found') {
          throw error;
        }
        logger.error("user.repository: updateDevice error", error)
        throw new Error('Failed to update device');
      }
    },
    async findByEmail(email) {
      const cacheKey = `user:email:${email}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        const object = User.build(cached, { isNewRecord: false })
        logger.debug(`Cache hit for user email: ${email}`);
        return object;
      }

      const user = await User.findByEmail(email);

      if (user) {
        await cache.set(cacheKey, user.toJSON(), 3600);
      }

      return user;
    },

    async findByUsername(username) {
      const cacheKey = `user:username:${username}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for username: ${username}`);
        return cached;
      }

      const user = await User.findByUsername(username);

      if (user) {
        await cache.set(cacheKey, user.toJSON(), 3600);
      }

      return user;
    },


    async findActiveUsers(options = {}) {
      return baseRepository.findAll({ status: 'active' }, options);
    },

    async searchUsers(searchTerm, options = {}) {
      const { Op } = require('sequelize');

      return baseRepository.findAll({
        [Op.or]: [
          { email: { [Op.like]: `%${searchTerm}%` } },
          { username: { [Op.like]: `%${searchTerm}%` } },
          { firstName: { [Op.like]: `%${searchTerm}%` } },
          { lastName: { [Op.like]: `%${searchTerm}%` } }
        ]
      }, options);
    },

    async updateLastLogin(userId) {
      return baseRepository.update(userId, {
        lastLoginAt: new Date(),
        loginAttempts: 0,
        lockedUntil: null
      });
    },

    async verifyEmail(userId, token) {
      const user = await baseRepository.findById(userId);

      if (!user || user.emailVerificationToken !== token) {
        throw new Error('Invalid verification token');
      }

      return baseRepository.update(userId, {
        emailVerified: true,
        emailVerificationToken: null
      });
    },

    async setPasswordResetToken(userId, token, expires) {
      return baseRepository.update(userId, {
        passwordResetToken: token,
        passwordResetExpires: expires
      });
    },

    async resetPassword(userId, token, newPassword) {
      const user = await baseRepository.findById(userId);

      if (!user || user.passwordResetToken !== token) {
        throw new Error('Invalid reset token');
      }

      if (user.passwordResetExpires < new Date()) {
        throw new Error('Reset token expired');
      }

      return baseRepository.update(userId, {
        password: newPassword,
        passwordResetToken: null,
        passwordResetExpires: null
      });
    },

    async getUserStatistics() {
      const { Op } = require('sequelize');
      const { getDatabase } = require('../config/database.config');
      const masterDb = getDatabase('write')
      const stats = await User.findAll({
        attributes: [
          [masterDb.fn('COUNT', masterDb.col('id')), 'total'],
          [masterDb.fn('COUNT', masterDb.literal('CASE WHEN status = "active" THEN 1 END')), 'active'],
          [masterDb.fn('COUNT', masterDb.literal('CASE WHEN emailVerified = true THEN 1 END')), 'verified'],
          'role'
        ],
        group: ['role']
      });

      return stats;
    },

    async cleanupExpiredTokens() {
      const { Op } = require('sequelize');

      return baseRepository.updateWhere({
        passwordResetExpires: {
          [Op.lt]: new Date()
        }
      }, {
        passwordResetToken: null,
        passwordResetExpires: null
      });
    }
  };
};

module.exports = { createUserRepository };