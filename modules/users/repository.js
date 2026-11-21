// LEGACY: unused (shadowed by models.User below); src/ is off limits to a moved module: const { User } = require('../models');
const { createBaseRepository } = require('../../core/db/base-repository');
// LEGACY: const { ValidationError } = require('../../core/errors/errors');
const { ValidationError, NotFoundError } = require('../../core/errors/errors');

const createUserRepository = ({ models }) => {
  const User = models.User
  const baseRepository = createBaseRepository(User);

  return {
    ...baseRepository,

    // User rows carry credentials/tokens (stripped by toJSON), so they are never served from the cache
    async findById(id, options = {}) {
      return baseRepository.findById(id, { ...options, skipCache: true });
    },

    async findByEmail(email) {
      // LEGACY (old code): Try cache first
      return User.findByEmail(email);
    },

    async findByUsername(username) {
      // LEGACY (old code): Try cache first
      return User.findByUsername(username);
    },

    // Soft-deleted rows (paranoid:false): used to tell "deleted account" apart from a plain duplicate
    async findDeletedByEmail(email) {
      const user = await User.findOne({ where: { email }, paranoid: false });
      return user && user.deletedAt ? user : null;
    },

    async findDeletedByUsername(username) {
      const user = await User.findOne({ where: { username }, paranoid: false });
      return user && user.deletedAt ? user : null;
    },

    // Restores a soft-deleted user; NotFoundError when the user does not exist or is not deleted
    async restore(id) {
      const user = await User.findByPk(id, { paranoid: false });
      if (!user || !user.deletedAt) throw new NotFoundError('Deleted user not found');
      await user.restore();
      return user;
    },

    async findActiveUsers(options = {}) {
      return baseRepository.findAll({ status: 'active' }, options);
    },

    async searchUsers(searchTerm, options = {}) {
      const { Op } = require('sequelize');
      const { filters = {}, ...rest } = options;

      // Escape LIKE wildcards so user input is matched literally
      const escaped = String(searchTerm).replace(/[\\%_]/g, '\\$&');
      const pattern = `%${escaped}%`;

      // Returns { rows, count } (paginated via page/limit)
      return baseRepository.findAndCountAll({
        [Op.and]: [
          filters,
          {
            [Op.or]: [
              { email: { [Op.iLike]: pattern } },
              { username: { [Op.iLike]: pattern } },
              { firstName: { [Op.iLike]: pattern } },
              { lastName: { [Op.iLike]: pattern } }
            ]
          }
        ]
      }, {
        order: [['createdAt', 'DESC']],
        attributes: { exclude: ['password'] },
        ...rest
      });
    },

    async updateLastLogin(userId) {
      return baseRepository.update(userId, {
        lastLoginAt: new Date(),
        loginAttempts: 0,
        lockedUntil: null
      });
    },

    async verifyEmail(userId, token) {
      const user = await baseRepository.findById(userId, { skipCache: true });

      if (!user || user.emailVerificationToken !== token) {
        throw new ValidationError('Invalid verification token');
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
      const user = await baseRepository.findById(userId, { skipCache: true });

      if (!user || user.passwordResetToken !== token) {
        throw new ValidationError('Invalid reset token');
      }

      if (user.passwordResetExpires < new Date()) {
        throw new ValidationError('Reset token expired');
      }

      return baseRepository.update(userId, {
        password: newPassword,
        passwordResetToken: null,
        passwordResetExpires: null
      });
    },

    async getUserStatistics() {
      const { fn, col, literal } = User.sequelize;

      const rows = await User.findAll({
        attributes: [
          'role',
          [fn('COUNT', col('id')), 'total'],
          [fn('COUNT', literal(`CASE WHEN "status" = 'active' THEN 1 END`)), 'active'],
          [fn('COUNT', literal('CASE WHEN "emailVerified" = true THEN 1 END')), 'verified']
        ],
        group: ['role'],
        raw: true
      });

      // Postgres returns COUNT as bigint (string)
      return rows.map(r => ({
        role: r.role,
        total: Number(r.total),
        active: Number(r.active),
        verified: Number(r.verified)
      }));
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