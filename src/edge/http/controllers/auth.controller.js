const { logger } = require('../../../utils/logger');
const nodemailer = require("nodemailer");
const { v4: uuidv4 } = require('uuid');
const { HTTP_STATUS, ERROR_MESSAGES } = require('../../../utils/constants');

const transporter = nodemailer.createTransport({
  host: "smtp.ethereal.email",
  port: 587,
  secure: false, // true for 465, false for other ports
  auth: {
    user: process.env.NODE_MAILER_USER,
    pass: process.env.NODE_MAILER_PASSWORD,
  },
});

function validateTokenForOtp(authHeader, jwt) {

  const action = {
    'valid': () => authHeader.split(' '),
    'genrateToken': token => jwt.verify(token),
    'error': (message) => {
      console.log('generating thsi error', message)
      throw new Error({ error: ERROR_MESSAGES.UNAUTHORIZED, message, status: 400 })
    }
  }

  const [bearer, token] = action[authHeader ? 'valid' : 'error']('Missing auth token');
  console.log('got htis bearer and token', bearer, token)
  return action[(bearer === 'Bearer' && token) ? 'genrateToken' : 'error'](token || 'Invalid auth token');
  // if (!authHeader) {
  //   throw new Error({
  //     error: ERROR_MESSAGES.UNAUTHORIZED,
  //     message: 'Missing authorization header'
  //   });
  // }

  // Extract token
  // if (bearer !== 'Bearer' || !token) {
  //   throw new Error({
  //     error: ERROR_MESSAGES.UNAUTHORIZED,
  //     message: 'Invalid authorization format'
  //   });
  // }

  // return jwt.verify(token);

}

async function generateMail(workEmail, randomOtp) {
  const info = await transporter.sendMail({
    from: process.env.NODE_MAILER_USER,
    to: `${workEmail}`,
    subject: "Conclavity - OTP verification",
    text: `Verify yourself with ${randomOtp}`
  });

  if (!info.accepted && !info.pending) {
    logger.error(`Failed to send the email`, JSON.stringify(info))
  }
  else logger.info(`Email ${info.messageId} sent`)

  return info;
}

const authController = {
  async login(request, reply) {
    try {
      const { workEmail } = request.body;
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!workEmail || !emailRegex.test(workEmail)) throw Error("Valid work email is required to proceed the login journey");


      const data = await request.server.container.resolve('userMediator').getUserByEmail(workEmail, false);

      const user = data.data;

      // if (user) throw Error('A user with this email already exist')
      const randomOtp = parseInt(Math.random() * 10000);

      await request.server.container.resolve('cache').cache.set(`otp_${workEmail}`, { otp: randomOtp, retries: 1 }, parseInt(process.env.OTP_EXPIRATION_S) || 60)

      const payload = { email: workEmail, newUser: user ? false : true };
      const token = request.server.jwt.sign(payload, { expiresIn: parseInt(process.env.OTP_EXPIRATION_MS) || 60 });

      // return { success: true, otp: randomOtp }
      // const info = await generateMail(workEmail, randomOtp);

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
      const { otp } = request.body;
      if (!otp) return reply.send({ message: "Verification failed, OTP required", })
      console.log('request headers', request.headers.authorization)
      const decoded = validateTokenForOtp(request.headers.authorization, request.server.jwt)

      const cache = request.server.container.resolve('cache');

      const cached = await cache.cache.get(`otp_${decoded.email}`);
      // Check if email and OTP match
      if (!cached || !decoded.email || cached.otp != otp) {
        console.log('this is the ', cached, decoded)
        return reply.status(400).send({ error: 'Invalid OTP or email' });
      }
      const validOtp = cached.otp;

      let result;
      const userMediator = request.server.container.resolve('userMediator');

      if (decoded.newUser) {
        result = await userMediator.createUser({ email: decoded.email })
      }
      else result = await userMediator.getUserByEmail(decoded.email);

      const user = result.data;
      const userToken = request.server.jwt.sign({ id: user.id, email: user.email })

      await cache.cache.delete(`otp_${decoded.email}`)

      return {
        success: true,
        accesstoken: userToken,
        refreshToken: uuidv4()
      };
    } catch (error) {
      logger.error('Login failed:' + error.message);
      const { status, message } = error;
      reply.code(status || 500).send({ success: false, message: message || 'Internal server error' });
    }

  },

  async resendOtp(request, reply) {
    try {
      const decoded = validateTokenForOtp(request.headers.authorization, request.server.jwt);
      const cache = request.server.container.resolve('cache').cache;

      const cached = await cache.get(`otp_${decoded.email}`);

      if (!cached || !cached.otp || !decoded.email) throw Error('Failed to resend OTP, access denied');

      if (cached.retries >= 3) {
        await cache.delete(`otp_${decoded.email}`)
        return reply.status(400).send({
          status: false,
          message: 'Cannot generate otp more than 3 times '
        })
      }


      await cache.delete(`otp_${decoded.email}`);
      const newOtp = parseInt(Math.random() * 10000);
      await cache.set(`otp_${decoded.email}`, { otp: newOtp, retries: cached.retries + 1 }, process.env.OTP_EXPIRATION_S || 60);

      // await generateMail(decoded.email, newOtp);

      reply.send({
        success: true,
        otp: newOtp
      })

    } catch (error) {
      reply.code(error.status || HTTP_STATUS.INTERNAL_SERVER_ERROR).send({
        success: false,
        message: error.message
      })
      logger.error('Failed to regenerate the otp for request ' + request.id)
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
      // const validator = request.server.container.resolve('userValidator');
      // const validatedData = await validator.validate(request.body, 'userCreate');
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
