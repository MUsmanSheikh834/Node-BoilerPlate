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
  console.log('got htis bearer and token', bearer, token)
  return action[(bearer === 'Bearer' && token) ? 'genrateToken' : 'error'](token || 'Invalid auth token');

}

module.exports = { validateTokenForOtp };