const { v4: uuidv4 } = require('uuid');
// LEGACY: unused (logger is not referenced)
// const { logger } = require('../../core/logger/logger');
const queue = require('../../core/config/queue');
const { UnauthorizedError, ForbiddenError, ValidationError } = require('../../core/errors/errors');

const { getAccessTokenExpiresIn, getRefreshTokenTtl } = require('../../core/config/app');

const REFRESH_TOKEN_TTL = getRefreshTokenTtl(); // seconds, from REFRESH_TOKEN_EXPIRES_IN (default 30d)

const createAuthService = ({ userRepository, cache: cacheDependency, publishToRabbit = queue.publishToRabbit }) => {
  // The DI 'cache' is the cache.config module ({ cache, ... }); accept a bare cache object too (tests)
  const cache = cacheDependency.cache || cacheDependency;

  return {
    async login(validatedData) {
      const email = validatedData.email;
      const processingPassword = validatedData.password;

      const user = await userRepository.findByEmail(email);
      
      // Same error for unknown user, locked account and bad password so the response doesn't reveal which
      if (!user) throw new UnauthorizedError('Invalid credentials');
      if (user.isLocked()) throw new UnauthorizedError('Invalid credentials');

      const isValid = await user.comparePassword(processingPassword);
      if (!isValid) {
        await user.incrementLoginAttempts();
        throw new UnauthorizedError('Invalid credentials');
      }

      if (user.status !== 'active') throw new ForbiddenError('Account is not active');

      await user.resetLoginAttempts();
      await userRepository.updateLastLogin(user.id);

      const refreshToken = uuidv4();
      await cache.set(`refresh_token:${refreshToken}`, { userId: user.id }, REFRESH_TOKEN_TTL);

      await publishToRabbit('events', 'user.login', {
        userId: user.id,
        timestamp: new Date(),
      });

      return {
        user: user.toJSON(), // toJSON strips the password hash and tokens
        refreshToken
      };
    },

    async refreshToken(refreshToken, jwt) {
      const tokenData = await cache.get(`refresh_token:${refreshToken}`);
      if (!tokenData) throw new UnauthorizedError('Invalid refresh token');

      const user = await userRepository.findById(tokenData.userId);
      if (!user || user.status !== 'active') throw new UnauthorizedError('User not found or inactive');

      const newAccessToken = await jwt.sign({
        id: user.id,
        email: user.email,
        role: user.role
      });

      const newRefreshToken = uuidv4();
      await cache.delete(`refresh_token:${refreshToken}`);
      await cache.set(`refresh_token:${newRefreshToken}`, { userId: user.id }, REFRESH_TOKEN_TTL);

      return {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresIn: getAccessTokenExpiresIn()
      };
    },

    async logout(userId, refreshToken) {
      if (refreshToken) {
        // Only revoke a token that belongs to the caller (when the caller is known)
        const tokenData = await cache.get(`refresh_token:${refreshToken}`);
        if (tokenData && (!userId || tokenData.userId === userId)) {
          userId = tokenData.userId;
          await cache.delete(`refresh_token:${refreshToken}`);
        }
      }

      await publishToRabbit('events', 'user.logout', {
        userId,
        timestamp: new Date()
      });
      return true;
    },

    async resetPassword(token, newPassword) {
      // findOne is uncached, so the token is always checked against the DB
      const user = await userRepository.findOne({ passwordResetToken: token });
      if (!user) throw new ValidationError('Invalid or expired reset token');

      if (user.passwordResetExpires < new Date()) {
        throw new ValidationError('Reset token has expired');
      }

      await userRepository.update(user.id, {
        password: newPassword,
        passwordResetToken: null,
        passwordResetExpires: null,
        loginAttempts: 0,
        lockedUntil: null
      });

      await publishToRabbit('events', 'user.password-reset', {
        userId: user.id,
        timestamp: new Date()
      });

      return true;
    },

    async requestPasswordReset(email) {
      const user = await userRepository.findByEmail(String(email).trim().toLowerCase());
      if (!user) return true;

      const resetToken = uuidv4();
      const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await userRepository.setPasswordResetToken(user.id, resetToken, expires);

      await publishToRabbit('events', 'notification.send-email', {
        type: 'password-reset',
        to: user.email,
        data: {
          name: user.firstName,
          resetLink: `${process.env.APP_URL}/reset-password?token=${resetToken}`
        }
      });

      return true;
    }
  };
};

module.exports = { createAuthService };
