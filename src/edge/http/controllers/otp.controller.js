const otpController = {
  async verifyOtpByEmail(request, reply) {
    const otpMediator = request.server.container.resolve("otpMediator");
    const { logger } = request.server.container.resolve("logger");
    const { email, otp } = request.body;

    try {
      await otpMediator.verifyOtpByEmail(email, otp);
      logger.info(`OTP verification successful for email: ${email}`);
      return reply.code(200).send({ message: "OTP verified successfully" });
    } catch (error) {
      logger.error(
        `OTP verification failed for email: ${email} - ${error.message}`,
      );
      return reply.code(400).send({ error: error.message });
    }
  },
};

module.exports = { otpController };
