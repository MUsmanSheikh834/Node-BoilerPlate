const bycrypt = require("bcrypt");

const createOtpService = (container) => {
  const authHelper = container.resolve("authHelper");
  const { logger } = container.resolve("logger");
  const { cache } = container.resolve("cache");

  return {
    generateOtp: () => {
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      logger.info(`Generated OTP: ${otp}`);
      return otp;
    },
    async verifyOtpByEmail(email, otp) {
      const cacheKey = `otp:verify-email:${email}`;
      const cachedOtp = await cache.get(cacheKey);
      if (!cachedOtp) {
        logger.warn(`No OTP found in cache for email: ${email}`);
        throw new Error("OTP has expired or does not exist");
      }
      if (await bycrypt.compare(String(otp), cachedOtp?.otpHash) !== true) {
        logger.warn(`Invalid OTP attempt for email: ${email}`);
        await authHelper.checkOtpRestrictions(email);
        const attemptsKey = `otp:attempts:${email}`;
        const attempts = (await cache.get(attemptsKey)) || 0;
        await cache.set(attemptsKey, parseInt(attempts) + 1, 900);
        throw new Error("Invalid OTP");
      }
      logger.info(`OTP verified successfully for email: ${email}`);
      await cache.delete(cacheKey);
      await cache.delete(`otp:attempts:${email}`);
      return true;
    },
  };
};

module.exports = { createOtpService };
