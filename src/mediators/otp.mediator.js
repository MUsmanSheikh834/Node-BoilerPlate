
const createOtpMediator = (container) => {
  const otpService = container.resolve("otpService");
  const { logger } = container.resolve("logger");
  return {
    async verifyOtpByEmail(email, otp) {
      try {
        const result = await otpService.verifyOtpByEmail(email, otp);
        logger.info(`OTP verification successful for email: ${email}`);
        return result;
      } catch (error) {
        logger.error(`OTP verification failed for email: ${email} - ${error.message}`);
        throw error;
      } 
  }
}
}
module.exports = { createOtpMediator };