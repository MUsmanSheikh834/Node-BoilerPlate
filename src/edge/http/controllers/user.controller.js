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
            reply.code(500).send({ success: false, message: 'failed to get the user' })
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
            reply.code(500).send({ success: false, message: 'failed to list the users' })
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

            const result = await userMediator.updateUser(userId, { ...request.body });
            reply.send(result);


        } catch (error) {
            logger.error(`Failed to update the user ${error}`)
            reply.code(500).send({ success: false, message: 'failed to update the user' })
        }
    },

    async regUserDevice(request, reply) {
        logger.info('Controller: regUserDevice started')
        try {
            const userMediator = request.server.container.resolve('userMediator')
            const result = await userMediator.addDevice({ userId: request.user?.id, ...request.body })
            logger.info('Controller: regUserDevice ended')
            return result;
        } catch (error) {
            logger.error(`Failed to registed the user device ${error}`)
            reply.code(500).send({ success: false, message: 'failed to register the user device' })
        }
    },

    async updateDevice(request, reply) {
        logger.info('Controller: updateDevice started')
        try {
            const userMediator = request.server.container.resolve('userMediator')
            const result = await userMediator.updateDevice({ userId: request.user?.id, ...request.body })
            logger.info('Controller: updateDevice ended')
            return result;
        } catch (error) {
            logger.error(`Failed to update the user device ${error}`)
            reply.code(500).send({ success: false, message: 'failed to register the user device' })
        }
    },

    async sendTestNotifciation(request, reply) {
        try {
            const userId = request.user?.id;
            const container = request.server.container;
            const notificationCallerStrategy = container.resolve('notificationCallerStrategy');
            await notificationCallerStrategy.generateTestNotification(userId);
            reply.send({ success: true, message: 'Test notification sent' });
        } catch (error) {
            logger.error(`Failed to send test notification ${error}`)
            reply.code(500).send({ success: false, message: 'failed to send test notification' })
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

    // File upload controllers
    async uploadFiles(request, reply) {
        logger.info('Controller: uploadFiles started');
        try {
            const userMediator = request.server.container.resolve('userMediator');
            const result = await userMediator.uploadFiles(request);
            logger.info('Controller: uploadFiles ended');
            reply.send(result);
        } catch (error) {
            logger.error(`Failed to upload files: ${error}`);
            reply.code(500).send({ success: false, message: 'Failed to upload files' });
        }
    },

    async getUserFiles(request, reply) {
        logger.info('Controller: getUserFiles started');
        try {
            const userMediator = request.server.container.resolve('userMediator');
            const result = await userMediator.getUserFiles(request);
            logger.info('Controller: getUserFiles ended');
            reply.send(result);
        } catch (error) {
            logger.error(`Failed to get user files: ${error}`);
            reply.code(500).send({ success: false, message: 'Failed to get user files' });
        }
    },

    async deleteFiles(request, reply) {
        logger.info('Controller: deleteFiles started');
        try {
            const userMediator = request.server.container.resolve('userMediator');
            const result = await userMediator.deleteFiles(request);
            logger.info('Controller: deleteFiles ended');
            reply.send(result);
        } catch (error) {
            logger.error(`Failed to delete files: ${error}`);
            reply.code(500).send({ success: false, message: 'Failed to delete files' });
        }
    },

}

module.exports = userController;