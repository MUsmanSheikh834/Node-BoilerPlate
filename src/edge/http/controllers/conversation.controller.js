const { logger } = require("../../../utils/logger");

const conversationController = {
    async getMessages(request, reply) {
        try {

            const { conversationId, type, status, unread = true, limit = 10, offset = 0, sortedBy } = request.query;

            const userId = request.user.id;
            const organizationId = request.user.organizationId;
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')
            // const validator = container.resolve('userValidator')
            // // Validate UUID
            // if (!validator.isUUID(userId)) {
            //     throw new Error('Invalid user ID format');
            // }
            const result = await conversationMediator.getMessages(userId, { conversationId, type, status, unread, limit, offset, organizationId, sortedBy })

            reply.send({ success: true, ...result });

        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },
    async createMessage(request, reply) {
        try {

            const testUserId = request.user.id;
            const organizationId = request.user.organizationId;

            // if (testUserId !== senderId && request.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.createMessage(testUserId, { senderId: testUserId, organizationId, ...request.body });
            reply.send({ success: true, messages: result });
        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },

    async updateMessage(request, reply) {
        try {
            const userId = request.user.id;
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.updateMessage(userId, request.params.messageId, {...request.body});
            reply.send({ success: true, messages: result[0] === 1 ? request.body : "No message updated" });

        } catch (error) {
            logger.error(`Failed to get the message ${error}`)
            throw error
        }
    },

    async markRead(request, reply) {
        try {
            const { id } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.markRead(id, request.body.conversationId);

            reply.send(result);
        } catch (error) {
            logger.error(`Failed to delete message ${error}`)
            throw error
        }
    },

       async addMembers(request, reply) {
        try {
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.addMembers({...request.body});

            reply.send(result);
        } catch (error) {
            logger.error(`Failed to add members ${error}`)
            throw error
        }
    },

     async toggle(request, reply) {
        try {
            const { id, organizationId } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.toggle({userId:id, organizationId,...request.body});

            reply.send({
                success: true,
                message: 'Toggle updated successfully',
                ...result.newValue
            });

        } catch (error) {
            logger.error(`Failed to add members ${error}`)
            throw error
        }
    },

    async deleteMessage(request, reply) {
        try {
            const { id } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.deleteMessage({ userId: id, ...request.params });

            reply.send({ success: true, messages: result ? "successfuly deleted" : "no message deleted" });
        } catch (error) {
            logger.error(`Failed to delete message ${error}`)
            throw error
        }
    },

    async createDraft(request, reply) {
        try {

            const { senderId } = request.body;

            const testUserId = request.user.id;
            // if (testUserId !== senderId && request.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.createDraft({ userId: testUserId, organizationId: request.user.organizationId, ...request.body });
            reply.send({ success: true, messages: result });

        } catch (error) {
            logger.error(`Failed to create the draft ${error}`)
            throw error
        }
    },
    async createSaved(request, reply) {
        try {
            const { id, organizationId } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.createSaved({ userId: id, organizationId, ...request.body });
            reply.send({ success: true, messages: result });
        } catch (error) {
            logger.error(`Failed to create saved ${error}`)
            throw error
        }
    },

    async updateSaved(request, reply) {
        try {
            const { id, organizationId } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.updateSaved(id, { ...request.body, organizationId });
            reply.send({ success: true, messages: result[0] !== 0 ? `successfuly updated status to ${request.body.status}` : "no message updated" });
        } catch (error) {
            logger.error(`Failed to update saved ${error}`)
            throw error
        }
    },

    async deleteSaved(request, reply) {
        try {
            const { id } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.deleteSaved({ userId: id, ...request.params });

            reply.send({ success: true, messages: result ? "successfuly deleted" : "no message deleted" });
        } catch (error) {
            logger.error(`Failed to delete saved ${error}`)
            throw error
        }
    },
    async getConversations(request, reply) {
        try {
            const userId = request.user.id;
            const filter = request.query;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getConversations(userId, filter);

            return {
                success: true,
                ...result
            }
        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },

    async createConversation(request, reply) {
        try {
            const userId = request.user.id;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.createConversation(userId, { ...request.body, organizationId: request.user.organizationId });
            return {
                success: true,
                conversation: result
            }
        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            throw error
        }
    },

    async updateConversation(request, reply) {
        try {
            const userId = request.user.id;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.updateConversation(userId, {...request.body});
            return {
                success: true,
                conversation: result
            }
        } catch (error) {
            logger.error(`Failed to update conversation ${error}`)
            reply.status(500).send({
                message: 'Failed to update conversation',
                error: error.message
            })
        }
    },

    async getMembers(request, reply) {
        try {
            const { organizationId } = request.user;

            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getMembers({ ...request.query, organizationId });

            reply.status(200).send({
                success: true,
                ...result
            })

        } catch (error) {
            logger.error(`Fialed to get the messages ${error}`)
            reply.status(500).send({
                message: 'Failed to get the members',
                error: error.message
            })
        }
    },

    async getHomePage(request, reply) {
        try {
            const userId = request.user.id;
            // const filter = request.query;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getHomePage(userId, {...request.query});

            return {
                success: true,
                ...result
            }
        } catch (error) {
            logger.error(`Fialed to get the home page ${error}`)
            reply.status(500).send({
                message: 'Failed to get the home page',
                error: error.message
            })
        }
    },

    async createEmoji(request, reply) {
        try {
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.createEmoji({...request.body});
            return {
                success: true,
                ...result
            }
        } catch (error) {
            logger.error(`Fialed to create the emoji ${error}`)
            reply.status(500).send({
                message: 'Failed to create the emoji',
                error: error.message
            })
        }
    },

    async getEmojis(request, reply) {
        try {
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getEmojis();
            return {
                success: true,
                result
            }
        } catch (error) {
            logger.error(`Fialed to get the emojis ${error}`)
            reply.status(500).send({
                message: 'Failed to get the emojis',
                error: error.message
            })
        }
    },

    async associateMessage(request, reply) {
        try {
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.associateMessage(request.user.id, {...request.body});
            return {
                success: true,
                result
            }
        } catch (error) {
            logger.error(`Fialed to associate the message ${error}`)
            reply.status(500).send({
                message: 'Failed to associate the message',
                error: error.message
            })
        }
    }
}

module.exports = conversationController;