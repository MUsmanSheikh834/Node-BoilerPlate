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
    message: error.message,
    details: error.message
});

// Entity -> plain object (Sequelize toJSON, Dates -> ISO strings) so proto string fields serialize correctly
const toPlain = (obj) => (obj == null ? obj : JSON.parse(JSON.stringify(obj)));

const toProtoOrder = (order) => {
    if (!order) return null;
    const o = toPlain(order);
    return {
        id: o.id,
        orderNumber: o.orderNumber,
        userId: o.userId,
        status: o.status,
        total: o.total,
        currency: o.currency,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt
    };
}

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

// Drop proto defaults ('' / null) recursively so ajv schemas only see what the client really sent
const stripDefaults = (value) => {
    if (Array.isArray(value)) return value.map(stripDefaults);
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value)
                .filter(([, v]) => v !== '' && v !== null && v !== undefined)
                .map(([k, v]) => [k, stripDefaults(v)])
        );
    }
    return value;
};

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

                logger.info({ userId: result.data.user.id }, 'gRPC user logged in');

                callback(null, toPlain(result));

            } catch (error) {
                logger.error({ err: error }, 'gRPC login failed');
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
                callback(null, toPlain(returnedData));

            } catch (error) {
                logger.error({ err: error }, 'gRPC GetUser error');
                callback(toGrpcError(error));
            }
        },

        // Public self-registration (AuthService.Register)
        async Register(call, callback) {
            try {
                const validator = container.resolve('userValidator');
                const userData = await validator.validate(stripDefaults(call.request), 'userCreate');
                const userMediator = container.resolve('userMediator');

                const returnedData = await userMediator.createUser(userData);

                callback(null, toPlain(returnedData));

            } catch (error) {
                logger.error({ err: error }, 'gRPC Register error');
                callback(toGrpcError(error));
            }
        },

        // Admin-only user creation (UserService.CreateUser)
        async CreateUser(call, callback) {
            try {
                requireAdmin(call);
                const data = stripDefaults(call.request);

                const validator = container.resolve('userValidator');
                const userData = await validator.validate(data, 'userCreate');
                const userMediator = container.resolve('userMediator');

                const returnedData = await userMediator.createUser(userData);

                callback(null, toPlain(returnedData));

            } catch (error) {
                logger.error({ err: error }, 'gRPC CreateUser error');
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

                callback(null, toPlain(updatedUser))

            } catch (error) {
                logger.error({ err: error }, 'gRPC UpdateUser error');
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
                logger.error({ err: error }, 'gRPC DeleteUser error');
                callback(toGrpcError(error));
            }
        },

        async ListUsers(call, callback) {
            try {
                requireAdmin(call);
                const { status, role, search } = call.request;
                // proto3 defaults unset ints to 0
                const page = call.request.page > 0 ? call.request.page : 1;
                const limit = Math.min(call.request.limit > 0 ? call.request.limit : 20, 100);

                const filters = {};
                if (status) filters.status = status;
                if (role) filters.role = role;

                const metaData = { filters, page, limit, search }

                const userMediator = container.resolve('userMediator');

                const result = await userMediator.listUsers(metaData);

                callback(null, {
                    users: result.data.map(toPlain).map(user => ({
                        id: user.id,
                        email: user.email,
                        username: user.username,
                        firstName: user.firstName,
                        lastName: user.lastName,
                        role: user.role,
                        status: user.status,
                        createdAt: user.createdAt
                    })),
                    total: result.pagination.total,
                    page: result.pagination.page,
                    total_pages: result.pagination.totalPages
                });
            } catch (error) {
                logger.error({ err: error }, 'gRPC ListUsers error');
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

                callback(null, { order: toProtoOrder(returnedData.data) });
            } catch (error) {
                logger.error({ err: error }, 'gRPC GetOrder error');
                callback(toGrpcError(error));
            }
        },

        async CreateOrder(call, callback) {
            try {
                const { items, shippingAddress, paymentMethod } = stripDefaults(call.request);
                const user = requireUser(call);
                const orderMediator = container.resolve('orderMediator');
                const validator = container.resolve('orderValidator');

                // The order schema is strict: only forward the fields it knows, never a client-supplied userId.
                // Proto carries price as string; the schema expects a number.
                const rawData = {
                    items: (items || []).map(item => ({ ...item, price: Number(item.price) })),
                    shippingAddress,
                    paymentMethod
                };
                const orderData = await validator.validate(rawData, 'orderCreate');

                const returnedData = await orderMediator.createOrder(user.id, orderData);

                callback(null, { order: toProtoOrder(returnedData.data) });
            } catch (error) {
                logger.error({ err: error }, 'gRPC CreateOrder error');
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
                callback(null, {
                    success: result.success,
                    data: toProtoOrder(result.data),
                    message: result.message
                });

            } catch (error) {
                logger.error({ err: error }, 'gRPC CancelOrder error');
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
                const filters = { targetUserId, limit: 100 };
                if (status) filters.status = status;

                // Page through all orders (mediator defaults to a single page of 20)
                for (let page = 1; !call.cancelled; page++) {
                    const returnedData = await orderMediator.listOrders({ ...filters, page });
                    const { data: orders, pagination } = returnedData;

                    for (const order of orders) {
                        if (call.cancelled) return;
                        call.write({ order: toProtoOrder(order) });
                    }

                    if (!orders.length || page >= pagination.totalPages) break;
                }

                if (!call.cancelled) call.end();
            } catch (error) {
                logger.error({ err: error }, 'gRPC StreamOrders error');
                if (!call.cancelled) call.destroy(toGrpcError(error));
            }
        },

        // Bidirectional streaming
        async OrderUpdates(call) {
            let orderMediator;
            try {
                orderMediator = container.resolve('orderMediator');
            } catch (error) {
                logger.error({ err: error }, 'gRPC OrderUpdates setup error');
                return call.destroy(toGrpcError(error));
            }

            // Process requests strictly in order; end the response only after pending updates finish
            let chain = Promise.resolve();
            let failed = false;

            call.on('data', (request) => {
                chain = chain.then(async () => {
                    if (failed || call.cancelled) return;
                    try {
                        // Changing an order's status is an admin operation
                        const admin = requireAdmin(call);
                        const { orderId, status } = request;
                        if (!orderId || !status) throw new ValidationError('orderId and status are required');

                        const { data: order } = await orderMediator.updateOrderStatus(orderId, status, { updatedBy: admin.id });

                        call.write({ order: toProtoOrder(order) });
                    } catch (error) {
                        failed = true;
                        logger.error({ err: error }, 'gRPC OrderUpdates error');
                        call.destroy(toGrpcError(error));
                    }
                });
            });

            call.on('end', () => {
                chain.then(() => { if (!failed && !call.cancelled) call.end(); });
            });

            call.on('cancelled', () => {
                failed = true;
                logger.debug('gRPC OrderUpdates cancelled by client');
            });

            call.on('error', (error) => {
                failed = true;
                logger.warn({ err: error }, 'gRPC OrderUpdates stream error');
            });
        }
    };
};

module.exports = createGrpcHandlers;
