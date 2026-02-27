const { otpController } = require("../controllers/otp.controller");

const otpRoutes = async (fastify, opts) => {
  fastify.post(
    "/verify-otp",
    {
      schema: {
        description: "Verify OTP for email",
        tags: ["otp"],
        body: {
          $ref: "emailVerification#",
        },

        responses: {
          200: {
            description: "OTP verified successfully",
          },
          400: {
            description: "OTP verification failed",
          },
        },
      },
    },
    otpController.verifyOtpByEmail,
  );
};
module.exports = otpRoutes;
