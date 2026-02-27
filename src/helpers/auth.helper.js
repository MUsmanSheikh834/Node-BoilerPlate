const {logger} = require("../utils/logger");

const createAuthHelper = (container) => {
  const cache = container.resolve("cache");
  return {
    checkOtpRestrictions: async (email) => {
      logger.info(`Checking OTP restrictions for user ${email}`);
      const otpAttempts = await cache.cache.get(`otp:attempts:${email}`);
      const otpLocked = await cache.cache.get(`otp:locked:${email}`);
      if (otpLocked) {
        throw new Error("OTP verification is temporarily locked");
      }
      if (otpAttempts && parseInt(otpAttempts) >= 5) {
        await cache.cache.set(`otp:locked:${email}`, "1", 900);
        throw new Error("Too many OTP attempts. Please try again later");
      }
      return true;
    },
  };
};

module.exports = { createAuthHelper };
