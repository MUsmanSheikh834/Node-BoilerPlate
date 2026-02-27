const { authController } = require("../controllers/auth.controller");
const { optionalAuth } = require("../../../hooks/auth.hook");

const authRoutes = async (fastify, options) => {
  // Register email
  fastify.post(
    "/register-email",
    {
      schema: {
        description: "Register a new user",
        tags: ["auth"],
        body: {
          type: "object",
          required: ["email"],
          properties: {
            email: { type: "string", format: "email" },
          },
        },
        response: {
          201: {
            type: "object",
            properties: {
              message: {
                type: "string",
                description:
                  "Registration successful. Please check your email for OTP.",
                example:
                  "Registration successful. Please check your email for OTP.",
              },
            },
          },
        },
      },
    },
    authController.registerEmail,
  );
  fastify.post(
    "/register",
    {
      schema: {
        description: "Register a new user",
        tags: ["auth"],
        body: { $ref: "userCreate#" },
        response: {
          201: {
            $ref: "userCreateResponse#",
          },
        },
      },
    },
    authController.register,
  );

  // Login
  fastify.post(
    "/login",
    {
      schema: {
        description: "User login",
        tags: ["auth"],
        body: { $ref: "login#" },
        response: {
          201: { $ref: "loginResponse#" },
        },
      },
    },
    authController.login,
  );

  // Refresh token
  fastify.post(
    "/refresh",
    {
      schema: {
        description: "Refresh access token",
        tags: ["auth"],
        body: {
          type: "object",
          required: ["refreshToken"],
          properties: {
            refreshToken: { type: "string" },
          },
        },
      },
    },
    authController.refreshToken,
  );

  // Logout
  fastify.post(
    "/logout",
    {
      preHandler: [optionalAuth],
      schema: {
        description: "User logout",
        tags: ["auth"],
      },
    },
    authController.logout,
  );

  // Forgot password
  fastify.post(
    "/forgot-password",
    {
      schema: {
        description: "Request password reset",
        tags: ["auth"],
        body: {
          type: "object",
          required: ["email"],
          properties: {
            email: { type: "string", format: "email" },
          },
        },
      },
    },
    authController.requestPasswordReset,
  );

  // Reset password
  fastify.post(
    "/reset-password",
    {
      schema: {
        description: "Reset password with token",
        tags: ["auth"],
        body: {
          type: "object",
          required: ["token", "newPassword"],
          properties: {
            token: { type: "string" },
            newPassword: { type: "string", minLength: 8 },
          },
        },
      },
    },
    authController.resetPassword,
  );
};

module.exports = authRoutes;
