const grpc = require('@grpc/grpc-js');
const { logger } = require('../../utils/logger');
const { UnauthorizedError, ForbiddenError, ValidationError } = require('../../utils/errors');

// Map AppError status codes to gRPC status codes
const HTTP_TO_GRPC = {
    400: grpc.status.INVALID_ARGUMENT,
    401: grpc.status.UNAUTHENTICATED,
    403: grpc.status.PERMISSION_DENIED,
    404: grpc.status.NOT_FOUND,
    409: grpc.status.ALREADY_EXISTS,
    501: grpc.status.UNIMPLEMENTED
};

const toGrpcError = (error) => ({
    code: HTTP_TO_GRPC[error.statusCode] ?? grpc.status.INTERNAL,
    message: error.message
});

// call.user is set by withAuth (middleware.js)
const requireUser = (call) => {
    if (!call.user) throw new UnauthorizedError('Authentication required');
    return call.user;
};

const requireAdmin = (call) => {
    const user = requireUser(call);
    if (user.role !== 'admin') throw new ForbiddenError('Admin role required');
    return user;
};

const requireSelfOrAdmin = (call, userId) => {
    const user = requireUser(call);
    if (user.id !== userId && user.role !== 'admin') throw new ForbiddenError('Not allowed to access this user');
    return user;
};

// proto-loader fills unset fields with defaults ('' / null); drop them so validation sees only what was sent
const definedFields = (obj) =>
    Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== null && v !== undefined));

const createGrpcHandlers = (container, jwt) => {
    return {

        async Login(call, callback) {
            try {
                // const { email, password } = call.request;
                const authMediator = container.resolve("authMediator");
                const result = await authMediator.login(call.request, jwt);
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

                logger.info(`User logged in: ${result.data.user.id}`);

                callback(null, result);

            } catch (error) {
                logger.error(`gRPC login failed ${error}`);
                callback(toGrpcError(error));
            }
        },

        // User service handlers
        async GetUser(call, callback) {
            try {
                const { userId } = call.request;
                requireSelfOrAdmin(call, userId);
                const userMediator = container.resolve('userMediator')

                const returnedData = await userMediator.getUser(userId);
                callback(null, returnedData);

            } catch (error) {
                logger.error(`gRPC GetUser error ${error}`);
                callback(toGrpcError(error));
            }
        },

        async CreateUser(call, callback) {
            try {
                const data = call.request;

                const validator = container.resolve('userValidator');
                const userData = await validator.validate(data, 'userCreate');
                const userMediator = container.resolve('userMediator');

                const returnedData = await userMediator.createUser(userData);

                callback(null, returnedData);

            } catch (error) {
                logger.error(`gRPC CreateUser error ${error}`);
                callback(toGrpcError(error));
            }
        },

        async UpdateUser(call, callback) {
            try {
                const { userId, ...fields } = call.request;
                if (!userId) throw new ValidationError('Failed to update the user, id is required')
                const requester = requireSelfOrAdmin(call, userId);

                const validator = container.resolve('userValidator')
                const userMediator = container.resolve('userMediator')

                const validatedData = await validator.validate(definedFields(fields), 'userUpdate');

                const updatedUser = await userMediator.updateUser(userId, validatedData, { isAdmin: requester.role === 'admin' })

                callback(null, { ...updatedUser })

            } catch (error) {
                logger.error(`gRPC UpdateUser error: ${error}`);
                callback(toGrpcError(error));
            }
        },
        async DeleteUser(call, callback) {
            try {
                const { userId } = call.request;
                requireSelfOrAdmin(call, userId);

                const userMediator = container.resolve('userMediator')
                const returnedData = await userMediator.deleteUser(userId)

                callback(null, returnedData);

            } catch (error) {
                logger.error(`gRPC delete user error: ${error}`);
                callback(toGrpcError(error));
            }
        },

        async ListUsers(call, callback) {
            try {
                requireAdmin(call);
                const { page = 1, limit = 20, status, role, search } = call.request;

                const filters = {};
                if (status) filters.status = status;
                if (role) filters.role = role;

                const metaData = { filters, page, limit, search }

                const userMediator = container.resolve('userMediator');

                const result = await userMediator.listUsers(metaData);

                callback(null, {
                    users: result.data.map(user => ({
                        id: user.id,
                        email: user.email,
                        username: user.username,
                        first_name: user.firstName,
                        last_name: user.lastName,
                        role: user.role,
                        status: user.status
                    })),
                    total: result.pagination.total,
                    page: result.pagination.page,
                    total_pages: result.pagination.totalPages
                });
            } catch (error) {
                logger.error(`gRPC ListUsers error: ${error}`);
                callback(toGrpcError(error));
            }
        },

        // Order service handlers
        async GetOrder(call, callback) {
            try {
                const { orderId } = call.request;
                const user = requireUser(call);
                const orderMediator = container.resolve('orderMediator');

                // Ownership (non-admin) is enforced by the mediator/service against the authenticated user
                const returnedData = await orderMediator.getOrder({ orderId, userId: user.id, userRole: user.role });
                const order = returnedData.data;

                callback(null, { order });
            } catch (error) {
                logger.error('gRPC GetOrder error:', error);
                callback(toGrpcError(error));
            }
        },

        async CreateOrder(call, callback) {
            try {
                const rawData = call.request;
                const user = requireUser(call);
                const orderMediator = container.resolve('orderMediator');
                const validator = container.resolve('orderValidator');

                const orderData = await validator.validate(rawData, 'orderCreate');

                const returnedData = await orderMediator.createOrder(user.id, orderData);
                const order = returnedData.data;

                callback(null, {
                    order: {
                        id: order.id,
                        orderNumber: order.orderNumber,
                        userId: order.userId,
                        status: order.status,
                        total: order.total,
                        currency: order.currency,
                        createdAt: order.createdAt,
                        updatedAt: order.updatedAt
                    }
                });
            } catch (error) {
                logger.error(`gRPC CreateOrder error: ${error}`);
                callback(toGrpcError(error));
            }
        },

        async CancelOrder(call, callback) {
            try {
                const { orderId, reason } = call.request;
                const user = requireUser(call);
                if (!reason) {
                    throw new ValidationError('Cancellation reason is required');
                }
                const orderMediator = container.resolve('orderMediator')
                const result = await orderMediator.cancelOrder(orderId, user.id, reason)
                callback(null, result);

            } catch (error) {
                logger.error(`Failed to cancel the order ${error}`);
                callback(toGrpcError(error));
            }
        },
        // Stream handlers
        async StreamOrders(call) {
            try {
                const user = requireUser(call);
                const orderMediator = container.resolve('orderMediator');
                const { userId, status } = call.request;

                // Non-admins can only stream their own orders
                const targetUserId = user.role === 'admin' && userId ? userId : user.id;
                const filters = { targetUserId };
                if (status) filters.status = status;

                const returnedData = await orderMediator.listOrders(filters);
                const orders = returnedData.data;

                for (const order of orders) {
                    call.write({ order });
                }

                call.end();
            } catch (error) {
                logger.error(`gRPC StreamOrders error: ${error}`);
                call.destroy(toGrpcError(error));
            }
        },

        // Bidirectional streaming
        async OrderUpdates(call) {
            const orderMediator = container.resolve('orderMediator');

            call.on('data', async (request) => {
                try {
                    // Changing an order's status is an admin operation
                    requireAdmin(call);
                    const { orderId, status } = request;

                    const { data: order } = await orderMediator.updateOrderStatus(orderId, status);

                    call.write({
                        order: {
                            id: order.id,
                            status: order.status,
                            updated_at: new Date().toISOString()
                        }
                    });
                } catch (error) {
                    logger.error('gRPC OrderUpdates error:', error);
                }
            });

            call.on('end', () => {
                call.end();
            });
        }
    };
};

module.exports = createGrpcHandlers;