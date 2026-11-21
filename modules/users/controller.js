const { ValidationError } = require('../../core/errors/errors');

const userController = {
    async getUser(request, reply) {
        const container = request.server.container;
        const userMediator = container.resolve('userMediator')
        const input = { params: request.params, query: request.query, body: request.body };

        // Own profile (no :userId): include profile completion data
        if (!request.params.userId) {
            return reply.send(await userMediator.getUserProfile(request.user ?? null, input));
        }
        // Validate UUID
        if (!container.resolve('userValidator').isUUID(request.params.userId)) {
            throw new ValidationError('Invalid user ID format');
        }
        const result = await userMediator.getUser(request.user ?? null, { params: { userId: request.params.userId } })
        reply.send(result);
    },
    async listUsers(request, reply) {
            // LEGACY (old code): Build filters
        const userMediator = request.server.container.resolve('userMediator')
        const result = await userMediator.listUsers(request.user ?? null, { query: request.query })
        reply.send(result);
    },
    async updateUser(request, reply) {
            // LEGACY (old code): Check authorization
            // LEGACY (old code): const validator = container.resolve('userValidator')
            // LEGACY (old code): Validate request
            // LEGACY (old code): const validatedData = await validator.validate(request.body, 'userUpdate');
        const { userId } = request.params;
        const container = request.server.container;
        if (!container.resolve('userValidator').isUUID(userId)) {
            throw new ValidationError('Invalid user ID format');
        }
        const userMediator = container.resolve('userMediator')
        const result = await userMediator.updateUser(request.user ?? null, { params: { userId }, body: request.body });
        reply.send(result);
    },
    async restoreUser(request, reply) {
        const userMediator = request.server.container.resolve('userMediator');
        const result = await userMediator.restoreUser(request.user ?? null, { params: { userId: request.params.userId } });
        reply.send(result);
    },
    async deleteUser(request, reply) {
            // LEGACY (old code): Check authorization
        const { userId } = request.params;
        const container = request.server.container;
        if (!container.resolve('userValidator').isUUID(userId)) {
            throw new ValidationError('Invalid user ID format');
        }
        const userMediator = container.resolve('userMediator')
        const result = await userMediator.deleteUser(request.user ?? null, { params: { userId } })
        reply.send(result);
    },
}

module.exports = userController;
