// const { logger } = require("../../../utils/logger");

// const authController = {
//   async login(request, response) {
//     try {
//       const jwt = request.server.jwt;
//       const validator = request.server.container.resolve("userValidator");
//       const validatedData = await validator.validate(request.body, "login");
//       const authMediator = request.server.container.resolve("authMediator");
//       const result = await authMediator.login(validatedData, jwt);
//       return response.code(200).send({
//         accessToken: result?.data?.accessToken,
//         refreshToken: result?.data?.refreshToken,
//         user: {
//           id: result?.data?.user?.id,
//           email: result?.data?.user?.email,
//           username: result?.data?.user?.username,
//         },
//       });
//     } catch (error) {
//       logger.error("Login failed:", error);
//       throw error;
//     }
//   },

//   async refreshToken(request) {
//     try {
//       const authMediator = request.server.container.resolve("authMediator");
//       const result = await authMediator.refreshToken(request.body, request);
//       return result;
//     } catch (error) {
//       logger.error("Token refresh failed:", error);
//       throw error;
//     }
//   },

//   async logout(request) {
//     try {
//       const authMediator = request.server.container.resolve("authMediator");
//       const result = await authMediator.logout(request.user);
//       return result;
//     } catch (error) {
//       logger.error("Logout failed:", error);
//       throw error;
//     }
//   },

//   async resetPassword(request) {
//     try {
//       const authMediator = request.server.container.resolve("authMediator");
//       const result = await authMediator.resetPassword(request.body);
//       return result;
//     } catch (error) {
//       logger.error("Password reset failed:", error);
//       throw error;
//     }
//   },

//   async register(request, responce) {
//     try {
//       const validator = request.server.container.resolve("userValidator");
//       const validatedData = await validator.validate(
//         request.body,
//         "userCreate"
//       );
//       const userMediator = request.server.container.resolve("userMediator");
//       const result = await userMediator.createUser(validatedData);
//       return responce.code(201).send(result);
//     } catch (error) {
//       logger.error("Register user failed:", error);
//       throw error;
//     }
//   },

//   async requestPasswordReset(request) {
//     try {
//       const authMediator = request.server.container.resolve("authMediator");
//       const result = await authMediator.requestPasswordReset(request.body);
//       return result;
//     } catch (error) {
//       logger.error("Forgot password failed:", error);
//       throw error;
//     }
//   },
// };

// module.exports = { authController };
