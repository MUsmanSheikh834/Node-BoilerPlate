   // src/utils/auth.utils.js

const { ERROR_MESSAGES } = require("./constants");

   function validateTokenForOtp(authHeader, jwt) {
     if (!authHeader) {
       throw new Error({
         error: ERROR_MESSAGES.UNAUTHORIZED,
         message: 'Missing authorization header'
       });
     }

     const [bearer, token] = authHeader.split(' ');
     if (bearer !== 'Bearer' || !token) {
       throw new Error({
         error: ERROR_MESSAGES.UNAUTHORIZED,
         message: 'Invalid authorization format'
       });
     }

     return jwt.verify(token);
   }

   module.exports = { validateTokenForOtp };