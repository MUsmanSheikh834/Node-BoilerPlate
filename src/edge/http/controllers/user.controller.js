const { logger } = require("../../../utils/logger");

const userController = {
    async getUser(request, reply) {
        try {
            const userId = request.user.id;
            const container = request.server.container;

            const userMediator = container.resolve('userMediator')
            // const validator = container.resolve('userValidator')
            // Validate UUID
            // if (!validator.isUUID(userId)) {
            //     throw new Error('Invalid user ID format');
            // }
            const result = await userMediator.getUser(userId)
            reply.send(result);

        } catch (error) {
            logger.error(`Fialed to get the user ${error}`)
            throw error
        }
    },
    async getMessages(request, reply) {
        try {

            const { conversationId, type, status, unread = true, limit = 10, offset = 0 } = request.query;

            const userId = request.user.id;
            const organizationId = request.user.organizationId;
            const container = request.server.container;

            const userMediator = container.resolve('userMediator')
            // const validator = container.resolve('userValidator')
            // // Validate UUID
            // if (!validator.isUUID(userId)) {
            //     throw new Error('Invalid user ID format');
            // }
            const result = await userMediator.getMessages(userId, { conversationId, type, status, unread, limit, offset, organizationId })
            reply.send({ success: true, messages: result });
        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },
    async createMessage(request, reply) {
        try {

            const { senderId, receiverId } = request.body;

            const testUserId = request.user.id;
            const organizationId = request.user.organizationId;

            if (testUserId !== senderId && testUserId !== receiverId && request.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')
            const container = request.server.container;

            const userMediator = container.resolve('userMediator')

            const result = await userMediator.createMessage(testUserId, { organizationId, ...request.body });
            reply.send({ success: true, messages: result });
        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },
    async createDraft(request, reply) {
        try {

            const { senderId } = request.body;

            const testUserId = request.user.id;
            if (testUserId !== senderId && request.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')
            const container = request.server.container;

            const userMediator = container.resolve('userMediator')

            const result = await userMediator.createDraft({ userId: testUserId, organizationId: request.user.organizationId, ...request.body });
            reply.send({ success: true, messages: result });

        } catch (error) {
            logger.error(`Fialed to create the draft ${error}`)
            throw error
        }
    },
    async createSaved(request, reply) {
        try {
            const { id, organizationId } = request.user;
            const container = request.server.container;
            const userMediator = container.resolve('userMediator')

            const result = await userMediator.createSaved({ userId: id, organizationId, ...request.body });
            reply.send({ success: true, messages: result });
        } catch (error) {
            logger.error(`Fialed to create the draft ${error}`)
            throw error
        }
    },
    async getConversations(request, reply) {
        try {
            const userId = request.user.id;
            const conversationId = request.query.conversationId;
            const userMediator = request.server.container.resolve('userMediator');
            const result = await userMediator.getConversations(userId, conversationId);

            return {
                success: true,
                conversations: result
            }
        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },

    async createConversation(request, reply) {
        try {
            const userId = request.user.id;
            const userMediator = request.server.container.resolve('userMediator');
            const result = await userMediator.createConversation(userId, { ...request.body, organizationId: request.user.organizationId });
            return {
                success: true,
                conversation: result
            }
        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },
    async getMembers(request, reply) {
        try {
            const { organizationId } = request.user;
            const { conversationId } = request.query;

            const userMediator = request.server.container.resolve('userMediator');
            const result = await userMediator.getMembers({ conversationId, organizationId });

            reply.status(200).send({
                success: true,
                members: result
            })

        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            reply.status(500).send({
                message: 'Failed to get the members',
                error: error.message
            })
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
            const result = await userMediator.listUsers({ page, limit, status, role, search, filters })
            reply.send(result);

        } catch (error) {
            logger.error(`Failed to list users ${error}`)
            throw error
        }
    },
    async updateUser(request, reply) {
        try {

            const userId = request.user?.id;
            // Check authorization

            const container = request.server.container;
            // const validator = container.resolve('userValidator')
            const userMediator = container.resolve('userMediator')
            // Validate request
            // const validatedData = await validator.validate(request.body, 'userUpdate');

            const result = await userMediator.updateUser(userId, request.body);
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
                throw new Error('Unauthorized to delete this user');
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