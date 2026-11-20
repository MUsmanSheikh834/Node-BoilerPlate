const { logger } = require("../../../utils/logger");
const { ForbiddenError, ValidationError } = require("../../../utils/errors");

const userController = {
    async getUser(request, reply) {
        try {

            const userId = request.params.userId || request.user.id;
            const container = request.server.container;

            const userMediator = container.resolve('userMediator')
            const validator = container.resolve('userValidator')
            // Validate UUID
            if (!validator.isUUID(userId)) {
                throw new ValidationError('Invalid user ID format');
            }
            const result = await userMediator.getUser(userId)
            reply.send(result);

        } catch (error) {
            logger.error(`Fialed to get the user ${error}`)
            throw error
        }
    },
    async listUsers(request, reply) {
        try {

            const { page = 1, limit = 20, status, role, search } = request.query;

            // Build filters
            const filters = {};
            if (status) filters.status = status;
            if (role) filters.role = role;
            const userMediator = request.server.container.resolve('userMediator')
            const result =  await userMediator.listUsers({ page, limit, status, role, search, filters })
            reply.send(result);

        } catch (error) {
            logger.error(`Failed to list users ${error}`)
            throw error
        }
    },
    async updateUser(request, reply) {
        try {

            const { userId } = request.params;
            const requesterId = request.user?.id;

            // Check authorization
            if (userId !== requesterId && request.user?.role !== 'admin') {
                throw new ForbiddenError('Unauthorized to update this user');
            }
            const container = request.server.container;
            // const validator = container.resolve('userValidator')
            const userMediator = container.resolve('userMediator')
            // Validate request
            // const validatedData = await validator.validate(request.body, 'userUpdate');

            const result = await userMediator.updateUser(userId, request.body, { isAdmin: request.user?.role === 'admin' });
            reply.send(result);


        } catch (error) {
            logger.error(`Failed to update the user ${error}`)
            throw error
        }
    },
    async deleteUser(request, reply) {
        try {

            const { userId } = request.params;
            const requesterId = request.user?.id;

            // Check authorization
            if (userId !== requesterId && request.user?.role !== 'admin') {
                throw new ForbiddenError('Unauthorized to delete this user');
            }
            const userMediator = request.server.container.resolve('userMediator')
            const result = await userMediator.deleteUser(userId)
            reply.send(result);


        } catch (error) {
            logger.error(`Failed ot delete the user ${error}`)
            throw error
        }
    },

}

module.exports = userController;