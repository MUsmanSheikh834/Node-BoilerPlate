// gRPC handlers of the auth module (proto service app.AuthService), moved verbatim from src/edge/grpc/handlers.js
// (phase 5c). AuthService is public: Login / Register need no token. Loaded by core/transports/grpc/server.js
// through the manifest (`transports.grpc`).
const { logger } = require('../../core/logger/logger');
const { toGrpcError, toPlain, stripDefaults } = require('../../core/transports/grpc/helpers');

const createGrpcHandlers = (container, jwt) => {
    const handlers = {

        async Login(call, callback) {
            try {
                // const { email, password } = call.request;
                const authMediator = container.resolve("authMediator");
                const result = await authMediator.login(null, { body: call.request }, { jwt });
                // const userRepository = container.resolve('userRepository')
                // const userService = container.resolve('userService')

                // // Find user by email
                // const user = await userRepository.findByEmail(email);

                // if (!user) {
                //     throw new Error('Invalid credentials');
                // }

                // // Check if account is locked
                // if (user.isLocked()) {
                //     throw new Error('Account is locked. Please try again later');
                // }

                // // Verify password
                // const isValidPassword = await user.comparePassword(password);

                // if (!isValidPassword) {
                //     // Increment login attempts
                //     await user.incrementLoginAttempts();
                //     throw new Error('Invalid credentials');
                // }

                // // Check if account is active
                // if (user.status !== 'active') {
                //     throw new Error('Account is not active');
                // }

                // // Reset login attempts
                // await user.resetLoginAttempts();

                // // Update last login
                // await userService.updateLastLogin(user.id);

                // // Generate tokens
                // const accessToken = await jwt.sign({
                //     id: user.id,
                //     email: user.email,
                //     role: user.role
                // });

                // const refreshToken = uuidv4();

                // // Store refresh token (in production, store in database)
                // // console.log('this is the cache', container.resolve('cache'))
                // await container.resolve('cache').cache.set(
                //     `refresh_token:${refreshToken}`,
                //     { userId: user.id },
                //     30 * 24 * 60 * 60 // 30 days
                // );

                logger.info({ userId: result.data.user.id }, 'gRPC user logged in');

                callback(null, toPlain(result));

            } catch (error) {
                callback(toGrpcError(error));
            }
        },

        // Public self-registration (AuthService.Register)
        async Register(call, callback) {
            try {
                const validator = container.resolve('userValidator');
                const userData = await validator.validate(stripDefaults(call.request), 'userCreate');
                const userMediator = container.resolve('userMediator');

                const returnedData = await userMediator.createUser(null, { body: userData });

                callback(null, toPlain(returnedData));

            } catch (error) {
                callback(toGrpcError(error));
            }
        },

    };
    return [{ service: 'app.AuthService', public: true, handlers }];
};

module.exports = createGrpcHandlers;
