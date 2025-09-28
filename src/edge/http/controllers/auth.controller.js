const { logger } = require('../../../utils/logger');
const { v4: uuidv4 } = require('uuid');
const { sendOtpEmail } = require("../../../helpers/email.helper");
const { validateTokenForOtp, cacheMiddleware } = require('../../../helpers/auth.helper');

const authController = {
  async login(request, reply) {
    logger.info('auth.controller.js: login started');
    try {
      const { workEmail } = request.body;

      const data = await request.server.container.resolve('userMediator').getUserByEmail(workEmail, false);
      const user = data.data;

      // const randomOtp = generateOtp()
      const { cache } = request.server.container.resolve('cache');

      const cacheKey = `otp:${workEmail}`;

      const randomOtp = await cacheMiddleware('login', { cache, cacheKey, email: workEmail });
      // console.log(randomOtp, "otp")

      // Send OTP via email
      await sendOtpEmail(workEmail, randomOtp);
      const payload = { email: workEmail, newUser: !user };
      const token = request.server.jwt.sign(payload, {
        expiresIn: parseInt(process.env.OTP_EXPIRATION_MS) || 60
      });

      const result = {
        success: true,
        token,
      };
      logger.info('auth.controller.js: login ended');
      return result;
    } catch (error) {
      logger.error('Login failed:', error);
      logger.info('auth.controller.js: login ended');
      throw error;
    }
  },

  async verifyOtp(request, reply) {
    logger.info('auth.controller.js: verifyOtp started');
    try {
      // const testAccount = await nodemailer.createTestAccount(); // <- creates ethereal account

      const fixedEmails = process.env.FIXED_OTP_EMAILS ? process.env.FIXED_OTP_EMAILS.split(',') : [];
      const fixedOtps = process.env.FIXED_OTPS ? process.env.FIXED_OTPS.split(',') : [];

      const { otp } = request.body;
      if (!otp) return reply.send({ message: "Verification failed, OTP required", })
      const { cache } = request.server.container.resolve('cache');

      const decoded = validateTokenForOtp(request.headers.authorization, request.server.jwt)
      logger.debug('Token decoded successfully' + decoded.email);
      const cacheKey = `otp:${decoded.email}`;

      if (fixedEmails.includes(request.body.email) && fixedOtps.includes(request.body.otp)) {
        logger.warn('Fixed Email and OTP found, avoiding OTP check');
      } else await cacheMiddleware('verifyOtp', { cache, cacheKey, email: decoded.email, otp })

      let result;
      const userMediator = request.server.container.resolve('userMediator');

      if (decoded.newUser) {
        result = await userMediator.createUser({ email: decoded.email, organizationId: process.env.ORGANIZATION_ID })
      }
      else result = await userMediator.getUserByEmail(decoded.email);

      const user = result.data;
      const userToken = request.server.jwt.sign({ id: user.id, email: user.email })

      await cache.delete(cacheKey)

      const { name, email, displayName, bio, organizationId, id, avatarUrl } = user;

      const resultObj = {
        success: true,
        accesstoken: userToken,
        refreshToken: uuidv4(),
        currentUser: { id, name, email, displayName, bio, organizationId, avatarUrl }
      };
      logger.info('auth.controller.js: verifyOtp ended');
      return resultObj;

    } catch (error) {
      logger.error('Login failed:' + error.message);
      logger.info('auth.controller.js: verifyOtp ended');
      const { status, message } = error;
      reply.code(status || 500).send({ success: false, message: message || 'Internal server error' });
    }

  },

  async resendOtp(request, reply) {
    logger.info('auth.controller.js: resendOtp started');
    try {
      const decoded = validateTokenForOtp(request.headers.authorization, request.server.jwt);
      const { cache } = request.server.container.resolve('cache');
      const cacheKey = `otp:${decoded.email}`;

      const randomOtp = await cacheMiddleware('resendOtp', { cache, cacheKey, email: decoded.email })

      await sendOtpEmail(decoded.email, randomOtp);

      reply.send({
        success: true,
        message: 'OTP generate successfully'
      });
      logger.info('auth.controller.js: resendOtp ended');

    } catch (error) {
      reply.code(error.status || 500).send({
        success: false,
        message: error.message
      });
      logger.error('Failed to regenerate the otp for request ' + request.id);
      logger.info('auth.controller.js: resendOtp ended');
    }
  },

  async refreshToken(request) {
    logger.info('auth.controller.js: refreshToken started');
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.refreshToken(request.body, request);
      reply.send(result);
      logger.info('auth.controller.js: refreshToken ended');
    } catch (error) {
      logger.error('Token refresh failed:', error);
      logger.info('auth.controller.js: refreshToken ended');
      throw error;
    }
  },

  async logout(request, reply) {
    logger.info('auth.controller.js: logout started');
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.logout(request.user);
      reply.send(result);
      logger.info('auth.controller.js: logout ended');
    } catch (error) {
      logger.error('Logout failed:', error);
      logger.info('auth.controller.js: logout ended');
      throw error;
    }
  },

  async resetPassword(request, reply) {
    logger.info('auth.controller.js: resetPassword started');
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.resetPassword(request.body);
      reply.send(result);
      logger.info('auth.controller.js: resetPassword ended');
    } catch (error) {
      logger.error('Password reset failed:', error);
      logger.info('auth.controller.js: resetPassword ended');
      throw error;
    }
  },

  async register(request, reply) {
    logger.info('auth.controller.js: register started');
    try {
      // const validator = request.server.container.resolve('userValidator');
      // const validatedData = await validator.validate(request.body, 'userCreate');
      const userMediator = request.server.container.resolve('userMediator');
      const result = await userMediator.createUser(request.body);
      reply.code(201).send(result);
      logger.info('auth.controller.js: register ended');
    } catch (error) {
      logger.error('Register user failed:', error);
      logger.info('auth.controller.js: register ended');
      throw error;
    }
  },

  async requestPasswordReset(request, reply) {
    logger.info('auth.controller.js: requestPasswordReset started');
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.requestPasswordReset(request.body);
      reply.send(result);
      logger.info('auth.controller.js: requestPasswordReset ended');
    } catch (error) {
      logger.error('Forgot password failed:', error);
      logger.info('auth.controller.js: requestPasswordReset ended');
      throw error;
    }
  }
};

module.exports = { authController };
