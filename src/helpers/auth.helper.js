// src/utils/auth.utils.js

const { ERROR_MESSAGES } = require("../utils/constants");

function validateTokenForOtp(authHeader, jwt) {
  const action = {
    'valid': () => authHeader.split(' '),
    'genrateToken': token => jwt.verify(token),
    'error': (message) => {
      throw new Error({ error: ERROR_MESSAGES.UNAUTHORIZED, message, status: 400 })
    }
  }

  const [bearer, token] = action[authHeader ? 'valid' : 'error']('Missing auth token');
  return action[(bearer === 'Bearer' && token) ? 'genrateToken' : 'error'](token || 'Invalid auth token');

}

const generateOtp = () => Math.floor(1000 + Math.random() * 9000); // 4-digit OTP

function checkRecord(existingMeta) {
  if (existingMeta && new Date(existingMeta.lockedUntil).getTime() > Date.now()) throw new Error(`You cannot perform login activites till ${existingMeta.lockedUntil}`);
}

async function cacheMiddleware(purpose, { cache, cacheKey, email, otp }) {
  const actions = {
    login: async () => {
      const randomOtp = generateOtp();
      const existingMeta = await cache.getHash(cacheKey)

      checkRecord(existingMeta);

      if (existingMeta.otp) throw new Error('OTP already generated')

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

      if (cached.retries > 3) {
        await cache.setHash(cacheKey, { lockedUntil: newExpiringTime }, newExpiringTime)
        throw new Error('cannot generate OTP more than three times')
      }


      const randomOtp = Math.floor(1000 + Math.random() * 9000); // 4-digit OTP
      await cache.setHash(cacheKey, { otp: randomOtp, retries: cached.retries + 1 }, process.env.OTP_EXPIRATION_S || 60);

      return randomOtp;

    },
    verifyOtp: async () => {

      const existingMeta = await cache.getHash(cacheKey)
      const extendedTIme = parseInt(process.env.BLOCK_LOGIN_TILL_MS) || (900 * 60 * 1000);

      checkRecord(existingMeta)

      await cache.incrementHash(cacheKey, 'retries', 1);

      if (parseInt(existingMeta?.retries) >= 3) await cache.setHash(cacheKey, { lockedUntil: new Date(Date.now() + extendedTIme) }, extendedTIme)

      // Check if email and OTP match
      if (!existingMeta || !email || existingMeta.otp != otp) {
        throw new Error('Invalid otp or email')
      }
    }
  }

  return await actions[purpose]()

}

module.exports = { validateTokenForOtp, generateOtp, cacheMiddleware };