const { authController } = require('../controllers/auth.controller');
const { optionalAuth } = require('../../../hooks/auth.hook');


const authRoutes = (fastify, options) => {
  // Register user
  fastify.post('/register', {
    schema: {
      description: 'Register a new user',
      tags: ['auth'],
      body: {
        type: 'object',
        required: ['email', 'password', 'firstName', 'lastName'],
        properties: {
          email: { type: 'string', format: 'email' },
          username: { type: 'string' },
          password: { type: 'string', minLength: 8 },
          firstName: { type: 'string' },
          lastName: { type: 'string' }
        }
      },
      response: {
        201: {
          description: 'User registered successfully',
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                email: { type: 'string' },
                username: { type: 'string' }
              }
            }
          }
        }
      }
    }
  }, authController.register);

  // Login
  fastify.post('/login', {
    schema: {
      description: 'User login',
      tags: ['auth'],
      body: {
        type: 'object',
        required: ['workEmail'],
        properties: {
          workEmail: { type: 'string', format: 'email' }
        }
      }
    }
  }, authController.login);

  fastify.post('/verifyOtp', {
    schema: {
      description: 'Verify OTP',
      security: [{ bearerAuth: [] }],
      tags: ['auth'],
      body: {
        type: 'object',
        required: ['otp'],
        properties: {
          otp: { type: 'number' }
        }
      }
    }
  }, authController.verifyOtp);

  fastify.post('/resendOtp', {
    schema: {
      description: 'Resend OTP',
      tags: ['auth'],
      security: [{ bearerAuth: [] }]
    }
  }, authController.resendOtp);

  // Refresh token
  fastify.post('/refresh', {
    schema: {
      description: 'Refresh access token',
      tags: ['auth'],
      body: {
        type: 'object',
        required: ['refreshToken'],
        properties: {
          refreshToken: { type: 'string' }
        }
      }
    }
  }, authController.refreshToken);

  // Logout
  fastify.post('/logout', {
    preHandler: [optionalAuth],
    schema: {
      description: 'User logout',
      tags: ['auth']
    }
  }, authController.logout);

  // Forgot password
  fastify.post('/forgot-password', {
    schema: {
      description: 'Request password reset',
      tags: ['auth'],
      body: {
        type: 'object',
        required: ['email'],
        properties: {
          email: { type: 'string', format: 'email' }
        }
      }
    }
  }, authController.requestPasswordReset);

  // Reset password
  fastify.post('/reset-password', {
    schema: {
      description: 'Reset password with token',
      tags: ['auth'],
      body: {
        type: 'object',
        required: ['token', 'newPassword'],
        properties: {
          token: { type: 'string' },
          newPassword: { type: 'string', minLength: 8 }
        }
      }
    }
  }, authController.resetPassword);
};

module.exports = authRoutes;