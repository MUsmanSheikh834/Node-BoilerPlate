// src/utils/auth.utils.js

const { ERROR_MESSAGES } = require("../utils/constants");
const { logger } = require("../utils/logger");

function validateTokenForOtp(authHeader, jwt) {
  logger.info('authHelper: validateTokenForOtp function started')
  const action = {
    'valid': () => authHeader.split(' '),
    'genrateToken': token => jwt.verify(token),
    'error': (message) => {
      throw new Error({ error: ERROR_MESSAGES.UNAUTHORIZED, message, status: 400 })
    }
  }

  const [bearer, token] = action[authHeader ? 'valid' : 'error']('Missing auth token');
  const result = action[(bearer === 'Bearer' && token) ? 'genrateToken' : 'error'](token || 'Invalid auth token');

  logger.info('authHelper: validateTokenForOtp function ended')
  return result;
}

const generateOtp = () => Math.floor(1000 + Math.random() * 9000); // 4-digit OTP

function checkRecord(existingMeta) {
  logger.debug("In the check record function, checking if user is locked");

  if (existingMeta && existingMeta.lockedUntil && new Date(existingMeta.lockedUntil).getTime() > Date.now()) {
    const lockTime = new Date(existingMeta.lockedUntil);
    const diffMs = lockTime.getTime() - Date.now();
    const diffMins = Math.ceil(diffMs / 1000 / 60); // round up to next full minute

    const formattedTime = `${diffMins} minute${diffMins !== 1 ? 's' : ''}`;
    logger.warn(`User is locked for ${formattedTime}`);

    const error = new Error(`Account temporarily locked. Please try again after ${formattedTime}`);
    // error.status = 403;
    throw error;
  }
}

async function cacheMiddleware(purpose, { cache, cacheKey, email, otp }) {
  logger.info('authHelper: CacheMiddleWare function started')
  logger.debug(`Purpose: ${purpose}, CacheKey: ${cacheKey}, Email: ${email}, OTP: ${otp}`)
  const actions = {
    login: async () => {
      const randomOtp = generateOtp();
      const existingMeta = await cache.getHash(cacheKey)

      checkRecord(existingMeta);

      if (existingMeta.otp) {
        logger.debug("OTP already generated, resending the OTP")
        return await actions.resendOtp()
      }

      await cache.setHash(
        cacheKey,
        { otp: randomOtp, retries: 0, lockedUntil: null },
        parseInt(process.env.OTP_EXPIRATION_S) || 60
      );

      return randomOtp;
    },

    resendOtp: async () => {
      const extendedTIme = parseInt(process.env.BLOCK_LOGIN_TILL_MS) || (900 * 60 * 1000);
      const cached = await cache.getHash(cacheKey);
      const newExpiringTime = new Date(Date.now() + extendedTIme)

      checkRecord(cached)

      if (!cached || !cached.otp || !email) throw Error('Failed to resend OTP, access denied ');

      if (parseInt(cached.retries) > 3) {
        logger.warn(`User exceeded OTP retry limit blo`);
        await cache.setHash(cacheKey, { lockedUntil: newExpiringTime }, extendedTIme / 1000)
        throw new Error('cannot generate OTP more than three times')
      }


      const randomOtp = Math.floor(1000 + Math.random() * 9000); // 4-digit OTP
      await cache.setHash(cacheKey, { otp: randomOtp, retries: parseInt(cached.retries) + 1 }, process.env.OTP_EXPIRATION_S || 60);

      return randomOtp;

    },
    verifyOtp: async () => {

      const existingMeta = await cache.getHash(cacheKey)
      const extendedTIme = parseInt(process.env.BLOCK_LOGIN_TILL_MS) || (900 * 60 * 1000);

      checkRecord(existingMeta)

      await cache.incrementHash(cacheKey, 'retries', 1);

      if (parseInt(existingMeta?.retries) >= 3) await cache.setHash(cacheKey, { lockedUntil: new Date(Date.now() + extendedTIme) }, extendedTIme / 1000)

      // Check if email and OTP match
      if (!existingMeta || !email || existingMeta.otp != otp) {
        throw new Error('Invalid otp or email')
      }
    }
  }

  const result = await actions[purpose]()
  logger.info('authHelper: CacheMiddleWare function ended')

  return result;
}

module.exports = { validateTokenForOtp, generateOtp, cacheMiddleware };