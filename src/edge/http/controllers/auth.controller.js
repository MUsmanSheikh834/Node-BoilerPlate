const { logger } = require('../../../utils/logger');
const nodemailer = require("nodemailer");
const { v4: uuidv4 } = require('uuid');

const authController = {
  async login(request, reply) {
    try {

      const transporter = nodemailer.createTransport({
        host: "smtp.ethereal.email",
        port: 587,
        secure: false, // true for 465, false for other ports
        auth: {
          user: process.env.NODE_MAILER_USER,
          pass: process.env.NODE_MAILER_PASSWORD,
        },
      });

      const { workEmail } = request.body;
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!workEmail || !emailRegex.test(workEmail)) throw Error("Valid work email is required to proceed the login journey");
      const randomOtp = parseInt(Math.random() * 10000);

      const token = request.server.jwt.sign({ email: workEmail, otp: randomOtp }, { expiresIn: parseInt(process.env.OTP_EXPIRATION_MS) || 60 });

      // return { success: true, otp: randomOtp }
      const info = await transporter.sendMail({
        from: process.env.NODE_MAILER_USER,
        to: `${workEmail}`,
        subject: "Conclavity - OTP verification",
        text: `Verify yourself with ${randomOtp}`
      });

      if (!info.accepted && !info.pending) {
        logger.error(`Failed to send the email`, JSON.stringify(info))
      }

      logger.info(`Email ${info.messageId} sent`)
      // const validator = request.server.container.resolve('userValidator')
      // const validatedData = await validator.validate(request.body, 'login');
      // const authMediator = request.server.container.resolve('authMediator');
      // const result = await authMediator.login(validatedData, request.server.jwt);
      return {
        success: true,
        token,
        otp: randomOtp
      };
    } catch (error) {
      logger.error('Login failed:', error);
      throw error;
    }
  },

  async verifyOtp(request, reply) {
    try {
      // const testAccount = await nodemailer.createTestAccount(); // <- creates ethereal account
      const { otp, workEmail } = request.body;

      if (!otp || !workEmail) return reply.send({ message: "Verification failed, valid OTP and work-email required", })

      const authHeader = request.headers.authorization;

      if (!authHeader) {
        return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
          error: ERROR_MESSAGES.UNAUTHORIZED,
          message: 'Missing authorization header'
        });
      }

      // Extract token
      const [bearer, token] = authHeader.split(' ');

      if (bearer !== 'Bearer' || !token) {
        return reply.code(HTTP_STATUS.UNAUTHORIZED).send({
          error: ERROR_MESSAGES.UNAUTHORIZED,
          message: 'Invalid authorization format'
        });
      }

      const decoded = request.server.jwt.verify(token);

      // Check if email and OTP match
      if (decoded.email !== workEmail || decoded.otp !== otp) {
        return reply.status(400).send({ error: 'Invalid OTP or email' });
      }

      const userMediator = request.server.container.resolve('userMediator');
      const result = await userMediator.createUser({ email: workEmail })

      const user = result.data;

      const userToken = request.server.jwt.sign({ id: user.id, email: user.email })

      return {
        success: true,
        accesstoken: userToken,
        refreshToken: uuidv4()
      };
    } catch (error) {
      logger.error('Login failed:', error);
      throw error;
    }

  },

  async refreshToken(request) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.refreshToken(request.body, request);

      reply.send(result);

    } catch (error) {
      logger.error('Token refresh failed:', error);
      throw error;
    }
  },

  async logout(request, reply) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.logout(request.user);
      reply.send(result);

    } catch (error) {
      logger.error('Logout failed:', error);
      throw error;
    }
  },

  async resetPassword(request, reply) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.resetPassword(request.body);
      reply.send(result);

    } catch (error) {
      logger.error('Password reset failed:', error);
      throw error;
    }
  },

  async register(request, reply) {
    try {
      const validator = request.server.container.resolve('userValidator');
      const validatedData = await validator.validate(request.body, 'userCreate');
      const userMediator = request.server.container.resolve('userMediator');
      const result = await userMediator.createUser(validatedData);

      reply.code(201).send(result);

    } catch (error) {
      logger.error('Register user failed:', error);
      throw error;
    }
  },

  async requestPasswordReset(request, reply) {
    try {
      const authMediator = request.server.container.resolve('authMediator');
      const result = await authMediator.requestPasswordReset(request.body);
      reply.send(result);

    } catch (error) {
      logger.error('Forgot password failed:', error);
      throw error;
    }
  }
};

module.exports = { authController };
