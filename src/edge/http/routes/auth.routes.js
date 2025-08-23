const { authController } = require('../controllers/auth.controller');
const { optionalAuth } = require('../../../hooks/auth.hook');


const authRoutes = (fastify, options) => {
  // Register user
  // fastify.post('/register', {
  //   schema: {
  //     description: 'Register a new user',
  //     tags: ['auth'],
  //     body: { $ref: 'userCreate#' },
  //     response: {
  //       201: {
  //         description: 'User registered successfully',
  //         type: 'object',
  //         properties: {
  //           success: { type: 'boolean' },
  //           data: {
  //             type: 'object',
  //             properties: {
  //               id: { type: 'string' },
  //               email: { type: 'string' },
  //               username: { type: 'string' }
  //             }
  //           }
  //         }
  //       }
  //     }
  //   }
  // }, authController.register);

  // Login
  fastify.post('/login', {
    schema: {
      description: 'User login',
      tags: ['auth'],
      body: {
        $ref: 'login#'
      },
      response: {
        200: {
          $ref: 'loginResponse#'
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
        $ref: 'verifyOtp#'
      },
      response: {
        200: {
          $ref: 'verifyOtpResponse#'
        }
      }

    }
  }, authController.verifyOtp);

  fastify.post('/resendOtp', {
    schema: {
      description: 'Resend OTP',
      tags: ['auth'],
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          $ref: 'resendOtpResponse#'
        }
      }
    }
  }, authController.resendOtp);

  // Refresh token
  // fastify.post('/refresh', {
  //   schema: {
  //     description: 'Refresh access token',
  //     tags: ['auth'],
  //     body: { $ref: 'refreshToken#' }
  //   }
  // }, authController.refreshToken);

  // // Logout
  // fastify.post('/logout', {
  //   preHandler: [optionalAuth],
  //   schema: {
  //     description: 'User logout',
  //     tags: ['auth']
  //   }
  // }, authController.logout);

  // // Forgot password
  // fastify.post('/forgot-password', {
  //   schema: {
  //     description: 'Request password reset',
  //     tags: ['auth'],
  //     body: {
  //       $ref: 'forgotPassword'
  //     }
  //   }
  // }, authController.requestPasswordReset);

  // // Reset password
  // fastify.post('/reset-password', {
  //   schema: {
  //     description: 'Reset password with token',
  //     tags: ['auth'],
  //     body: {
  //       $ref: 'resetPassword'
  //     }
  //   }
  // }, authController.resetPassword);
};

module.exports = authRoutes;