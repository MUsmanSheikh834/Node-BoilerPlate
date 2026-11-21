// gRPC handlers of the users module (proto service app.UserService), moved verbatim from src/edge/grpc/handlers.js
// (phase 5c). Every method needs a token (core wraps them with withAuth). Loaded through the manifest (`transports.grpc`).
const { ValidationError } = require('../../core/errors/errors');
const { toGrpcError, toPlain, requireUser, definedFields, stripDefaults } = require('../../core/transports/grpc/helpers');

const createGrpcHandlers = (container) => {
    const handlers = {

        // User service handlers
        async GetUser(call, callback) {
            try {
                const { userId } = call.request;
                const user = requireUser(call);
                const userMediator = container.resolve('userMediator')
                // LEGACY (old code): const { userService } = container;

                const returnedData = await userMediator.getUser(user, { params: { userId } });
                callback(null, toPlain(returnedData));

            } catch (error) {
                callback(toGrpcError(error));
            }
        },

        // Admin-only user creation (UserService.CreateUser)
        async CreateUser(call, callback) {
            try {
                const admin = requireUser(call);
                const data = stripDefaults(call.request);

                const validator = container.resolve('userValidator');
                const userData = await validator.validate(data, 'userCreate');
                const userMediator = container.resolve('userMediator');

                const returnedData = await userMediator.createUser(admin, { body: userData });

                callback(null, toPlain(returnedData));

            } catch (error) {
                callback(toGrpcError(error));
            }
        },

        async UpdateUser(call, callback) {
            try {
                const { userId, ...fields } = call.request;
                if (!userId) throw new ValidationError('Failed to update the user, id is required')
                const requester = requireUser(call);

                const validator = container.resolve('userValidator')
                const userMediator = container.resolve('userMediator')

                const validatedData = await validator.validate(definedFields(fields), 'userUpdate');

                const updatedUser = await userMediator.updateUser(requester, { params: { userId }, body: validatedData })

                callback(null, toPlain(updatedUser))

            } catch (error) {
                callback(toGrpcError(error));
            }
        },
        async DeleteUser(call, callback) {
            try {
                const { userId } = call.request;
                const user = requireUser(call);

                const userMediator = container.resolve('userMediator')
                const returnedData = await userMediator.deleteUser(user, { params: { userId } })

                callback(null, returnedData);

            } catch (error) {
                callback(toGrpcError(error));
            }
        },

        async ListUsers(call, callback) {
            try {
                const admin = requireUser(call);
                const { status, role, search } = call.request;
                // proto3 defaults unset ints to 0
                const page = call.request.page > 0 ? call.request.page : 1;
                const limit = Math.min(call.request.limit > 0 ? call.request.limit : 20, 100);

                const query = { page, limit };
                if (status) query.status = status;
                if (role) query.role = role;
                if (search) query.search = search;

                const userMediator = container.resolve('userMediator');

                const result = await userMediator.listUsers(admin, { query });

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
                callback(toGrpcError(error));
            }
        },

    };
    return [{ service: 'app.UserService', handlers }];
};

module.exports = createGrpcHandlers;
