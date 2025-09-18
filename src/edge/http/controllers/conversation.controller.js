const { logger } = require("../../../utils/logger");

const conversationController = {
    async getMessages(request, reply) {
        try {
            logger.info('Get Messages controller hit')
            const { conversationId, type, status, unread, limit = 10, page = 1, sortedBy, advanceSearchField, searchParam, fromDate, toDate } = request.query;

            const userId = request.user.id;
            const organizationId = request.user.organizationId;
            const container = request.server.container;
            const offset = limit * Math.max(page - 1, 0);
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.getMessages(userId, { conversationId, type, status, unread, limit, offset, organizationId, sortedBy, advanceSearchField, searchParam, fromDate, toDate, limit: searchParam ? null : limit })

            reply.send({ success: true, ...result });
            logger.info(`Get Message controller returned`)
        } catch (error) {
            logger.error(`Failed to get the messages ${error}`)
            reply.status(500).send({
                message: 'Failed to get the messages',
                error: error.message
            })
        }
    },
    async createMessage(request, reply) {
        try {

            logger.info('Create Messages controller hit')
            const testUserId = request.user.id;
            const organizationId = request.user.organizationId;

            // if (testUserId !== senderId && request.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.createMessage(testUserId, { senderId: testUserId, organizationId, ...request.body });
            reply.send({ success: true, messages: result });
            logger.info(`Create Message controller returned`)

        } catch (error) {
            logger.error(`Failed to create the message ${error}`)
            reply.status(500).send({
                message: 'Failed to create the message',
                error: error.message
            })
        }
    },

    async updateMessage(request, reply) {
        try {
            logger.info('Update Messages controller hit')
            const userId = request.user.id;
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.updateMessage(userId, request.params.messageId, { ...request.body });
            reply.send({ success: true, messages: result ? request.body : "No message updated" });

            logger.info(`Update Message controller returned`)
        } catch (error) {
            logger.error(`Failed to update the message ${error}`)
            reply.status(500).send({
                message: 'Failed to update the message',
                error: error.message
            })
        }
    },

    async markRead(request, reply) {
        try {
            logger.info('Read Messages controller hit')
            const { id } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.markRead(id, request.body.conversationId);

            reply.send(result);
            logger.info(`Read Message controller returned successfully`)
        } catch (error) {
            logger.error(`Failed to read the message ${error}`)
            reply.status(500).send({
                message: 'Failed to read the message',
                error: error.message
            })
        }
    },

    async addMembers(request, reply) {
        try {
            logger.info('Add member controller hit')
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.addMembers({ ...request.body });

            reply.send(result);
            logger.info(`Add member controller returned with success`)
        } catch (error) {
            logger.error(`Fialed to add members ${error}`)
            reply.status(500).send({
                message: 'Failed to add members',
                error: error.message
            })
        }
    },

    async toggle(request, reply) {
        try {
            logger.info('Toggle controller hit')
            const { id, organizationId } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.toggle({ userId: id, organizationId, ...request.body });

            reply.send({
                success: true,
                message: 'Toggle updated successfully',
                toggle: result
            });
            logger.info(`Toggle controller returned`)
        } catch (error) {
            logger.error(`Failed to change the toggle ${error}`)
            reply.status(500).send({
                message: 'Failed to change the toggle',
                error: error.message
            })
        }
    },

    async deleteMessage(request, reply) {
        try {
            logger.info('Delete Messages controller hit')
            const { id } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.deleteMessage({ userId: id, ...request.params });

            reply.send({ success: true, messages: result ? "successfuly deleted" : "no message deleted" });
            logger.info(`Delete Message controller returned`)
        } catch (error) {
            logger.error(`Failed to delete the message ${error}`)
            reply.status(500).send({
                message: 'Failed to delete the message',
                error: error.message
            })
        }
    },

    async createDraft(request, reply) {
        try {
            logger.info('Create draft controller hit')
            const testUserId = request.user.id;
            // if (testUserId !== senderId && request.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.createDraft({ userId: testUserId, organizationId: request.user.organizationId, ...request.body, senderId: testUserId, sender: { id: request.user.id } });

            reply.send({ success: true, messages: result });

            logger.info(`Create draft controller returned with success`)
        } catch (error) {
            logger.error(`Failed to create draft ${error}`)
            reply.status(500).send({
                message: 'Failed to create draft',
                error: error.message
            })
        }
    },

    async updateDraft(request, reply) {
        try {
            logger.info('Update Draft controller hit')
            const testUserId = request.user.id;
            // if (testUserId !== senderId && request.user?.role !== 'admin') throw new Error('Cannot add message, unauthenticated')
            const container = request.server.container;

            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.updateDraft({ userId: testUserId, organizationId: request.user.organizationId, ...request.body });
            reply.send({ success: true, message: result });

            logger.info(`Update Draft controller returned with success`)
        } catch (error) {
            logger.error(`Failed to update draft ${error}`)
            reply.status(500).send({
                message: 'Failed to update draft',
                error: error.message
            })
        }
    },

    async createSaved(request, reply) {
        try {
            logger.info('Create saved controller hit')
            const { id, organizationId } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.createSaved({ userId: id, organizationId, ...request.body });
            reply.send({ success: true, messages: result });
            logger.info(`Create saved controller returned with success`)
        } catch (error) {
            logger.error(`Failed to save the message${error}`)
            reply.status(500).send({
                message: 'Failed to save the message',
                error: error.message
            })
        }
    },

    async updateSaved(request, reply) {
        try {
            logger.info('Update saved controller hit')
            const { id, organizationId } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.updateSaved(id, { ...request.body, organizationId });
            reply.send({ success: true, messages: result[0] !== 0 ? `successfuly updated status to ${request.body.status}` : "no message updated" });
            logger.info(`Update saved controller returned with success`)
        } catch (error) {
            logger.error(`Failed to update saved status ${error}`)
            reply.status(500).send({
                message: 'Failed to update saved status',
                error: error.message
            })
        }
    },

    async deleteSaved(request, reply) {
        try {
            logger.info('Delete saved controller hit')
            const { id } = request.user;
            const container = request.server.container;
            const conversationMediator = container.resolve('conversationMediator')

            const result = await conversationMediator.deleteSaved({ userId: id, ...request.params });

            reply.send({ success: true, messages: result ? "successfuly deleted" : "no message deleted" });
            logger.info(`Delete saved controller returned with success`)
        } catch (error) {
            logger.error(`Failed to unsave message ${error}`)
            reply.status(500).send({
                message: 'Failed to unsave message',
                error: error.message
            })
        }
    },
    async getConversations(request, reply) {
        try {
            logger.info('Get conversations controller hit')
            const userId = request.user.id;
            const filter = { ...request.query };
            const { limit = 10, page = 1 } = filter;
            const offset = limit * Math.max(page - 1, 0);

            logger.debug('Limit is set to null for search')
            if (filter.searchParam) filter.limit = null;
            // filter.limit && (filter.limit = filter.searchParam ? null : filter.limit);

            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getConversations(userId, { ...filter, offset });

            logger.info(`Get conversations controller returned with success`)
            return {
                success: true,
                ...result
            }
        } catch (error) {
            logger.error(`Failed to get conversation ${error}`)
            reply.status(500).send({
                message: 'Failed to get conversation',
                error: error.message
            })
        }
    },

    async createConversation(request, reply) {
        try {
            logger.info('Create conversation controller hit')
            const userId = request.user.id;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const { members } = request.body;

            if (members && members.some(mem => mem.id === process.env.AI_USER_ID || mem.id === userId)) throw new Error("Cannot add AI user or current user to conversation");
            const result = await conversationMediator.createConversation(userId, { ...request.body, organizationId: request.user.organizationId });

            const { id, type, title, description, createdAt, lastMessageAt, createdBy, toggle, public, organizationId } = result;

            logger.debug('Emitting new conversation event to members');
            [...[request.body.members ? request.body.members : []], { id: userId }].forEach(member => request.server.io.to(`user:${member.id}`).emit('service:new-conversation', { id, type, title, description, toggle, public, createdAt, createdBy, lastMessageAt, organizationId }))

            reply.code(200).send({
                success: true,
                conversation: result
            })
            logger.info(`Create conversation controller returned with success`)

            //removing it since we don't need AI to start conversation when the ideation is created
            // if (request.body.type === 'ideation') {
            //     // const { publishToRabbit } = request.server.container.resolve('queue');
            //     // await publishToRabbit('events', 'service.server.new-conversation', { conversationId: result.id, userId });
            //     await conversationMediator.createIdeationMessage(userId, { organizationId: request.user.organizationId, conversationId: result.id, ...request.body, io: request.server.io })
            // }

        } catch (error) {
            logger.error(`Failed to create conversation ${error}`)
            reply.status(500).send({
                message: 'Failed to create conversation',
                error: error.message
            })
        }
    },

    async updateConversation(request, reply) {
        try {
            logger.info('Update conversation controller hit')
            const userId = request.user.id;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.updateConversation(userId, { ...request.body });
            logger.info(`Update conversation controller returned with success`)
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
            logger.info('Get members controller hit')
            const { organizationId, id } = request.user;
            const filter = { ...request.query };
            const { limit = 10, page = 1 } = request.query;

            const offset = limit * Math.max(page - 1, 0);
            limit && (filter.limit = filter.searchParam ? null : limit);
            filter.limit === null && logger.debug('Limit is set to null for search')

            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getMembers({ ...filter, offset, organizationId, userId: id });

            reply.status(200).send({
                success: true,
                ...result
            })
            logger.info('Get members controller returned with success')
        } catch (error) {
            logger.error(`Failed to get the members ${error}`)
            reply.status(500).send({
                message: 'Failed to get the members',
                error: error.message
            })
        }
    },

    async getHomePage(request, reply) {
        try {
            logger.info('Get home page controller hit')
            const { id, organizationId } = request.user;
            const { limit = 10, page = 1, searchParam } = request.query;
            logger.debug(`Query params - limit: ${limit}, page: ${page}, searchParam: ${searchParam}`);

            const offset = limit * Math.max(page - 1, 0);

            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getHomePage(id, { organizationId, ...request.query, offset, limit: searchParam ? null : limit });

            logger.info('Get home page controller returned with success');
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
            logger.info('Create emoji controller hit')
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.createEmoji({ ...request.body });
            logger.info('Create emoji controller returned with success')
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
            logger.info('Get emojis controller hit')
            const { limit = 10, page = 1 } = request.query;
            const offset = limit * Math.max(page - 1, 0);
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getEmojis({ ...request.query, offset });
            logger.info('Get emojis controller returned with success')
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
            logger.info('Associate message controller hit')
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.associateMessage(request.user.id, { ...request.body });
            logger.info('Associate message controller returned with success')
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
    },

    async getMedia(request, reply) {
        try {
            logger.info('Get media controller hit')
            const { id, organizationId } = request.user;
            const { limit = 10, page = 1, searchParam } = request.query;
            const offset = limit * Math.max(page - 1, 0);
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.getMedia(id, { organizationId, offset, ...request.query, limit: searchParam ? null : limit });
            logger.info('Get media controller returned with success')
            return {
                success: true,
                ...result
            }
        } catch (error) {
            logger.error(`Failed to get media ${error}`)
            reply.status(500).send({
                message: 'Failed to get media',
                error: error.message
            })
        }
    },

    async uploadFile(request, reply) {
        try {
            logger.info('Upload file controller hit')
            const data = request.files();
            const { uploadMultipleFiles } = require("../../../helpers/file.helper");
            logger.debug('Starting file upload process');

            const uploadResults = await uploadMultipleFiles(request.user.id, data);

            logger.info('File uploaded successfully')
            return {
                message: 'File uploads processed',
                results: uploadResults
            };



        } catch (error) {
            logger.error(`Fialed to UPLOAD the file ${error}`)
            reply.status(500).send({
                message: 'Failed to UPLOAD the file',
                error: error.message
            })
        }
    },

    async createIdeationMessage(request, reply) {
        try {
            logger.info('Create ideation message controller hit')
            const { id, organizationId } = request.user;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.createIdeationMessage(id, { organizationId, ...request.body, io: request.server.io });
            logger.info('Create ideation message controller returned with success')
            return { ...result }
        } catch (error) {
            logger.error(`Failed to create message ${error}`)
            reply.status(500).send({
                message: 'Failed to create message',
                error: error.message
            })
        }
    },

    async deleteFile(request, reply) {
        try {
            logger.info('Delete file controller hit')
            const { keys } = request.body;
            const id = request.user.id;

            const { deleteMultipleFiles } = require("../../../helpers/file.helper");

            await deleteMultipleFiles(id, keys);

            logger.info('Delete file controller returned with success')
            return {
                message: 'File(s) deleted successfully',
                deletedKey: keys
            };
        } catch (error) {
            logger.error(`Failed to DELETE the file ${error}`)
            reply.status(500).send({
                message: 'Failed to DELETE the file',
                error
            })
        }
    },

    async summarizeChat(request, reply) {
        try {
            logger.info('Summarize chat controller hit')
            const { id, organizationId } = request.user;
            const { conversationId } = request.body;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.summarizeChat(id, { organizationId, conversationId, io: request.server.io });
            logger.info('Summarize chat controller returned with success')
            return { ...result }
        } catch (error) {
            logger.error(`Failed to summarize chat ${error}`)
            reply.status(500).send({
                message: 'Failed to summarize chat',
                error: error.message
            })
        }
    },

    async createNewAdmin(request, reply) {
        try {
            logger.info('Create new admin controller hit')
            const { id, organizationId } = request.user;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.createNewAdmin(id, { organizationId, ...request.body });
            logger.info('Create new admin controller returned with success')
            return { ...result }
        } catch (error) {
            console.error(error)
            logger.error(`Failed to create new admin ${error}`)
            reply.status(500).send({
                message: 'Failed to create new admin',
                error: error.message
            })
        }
    },

    async removeAdmin(request, reply) {
        try {
            logger.info('Remove admin controller hit')
            const { id, organizationId } = request.user;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.removeAdmin(id, { organizationId, ...request.body });
            logger.info('Remove admin controller returned with success')
            return { ...result }
        } catch (error) {
            logger.error(`Failed to remove admin ${error}`)
            reply.status(500).send({
                message: 'Failed to remove admin',
                error: error.message
            })
        }
    },

    async removeMember(request, reply) {
        try {
            logger.info('Remove member controller hit')
            const { id, organizationId } = request.user;
            const conversationMediator = request.server.container.resolve('conversationMediator');
            const result = await conversationMediator.removeMember(id, { organizationId, ...request.body });
            logger.info('Remove member controller returned with success')
            return { ...result }
        } catch (error) {
            logger.error(`Failed to remove member ${error}`)
            reply.status(500).send({
                message: 'Failed to remove member',
                error: error.message
            })
        }
    },

    async leaveConversation(request, reply) {
        try {
            logger.info('Leave conversation controller hit')
            const { id, organizationId } = request.user;
            const conversationMediator = request.server.container.resolve('conversationMediator');

            const { affectedCount, memberId, isCreator } = await conversationMediator.leaveConversation(id, { organizationId, ...request.body });
            logger.info('Leave conversation controller returned with success')
            return {
                success: !!affectedCount,
                affectedCount,
                message: affectedCount
                    ? memberId && isCreator
                        ? 'Admin transferred successfully'
                        : 'Left conversation successfully'
                    : "No changes made"
            };
        } catch (error) {
            logger.error(`Failed to leave conversation ${error}`)
            reply.status(500).send({
                message: 'Failed to leave conversation',
                error: error.message
            })
        }
    },

    async getConversationDetails(request, reply) {
        try {
            logger.info('Get conversation details controller hit')
            const { id, organizationId } = request.user;
            const conversationMediator = request.server.container.resolve('conversationMediator');

            const result = await conversationMediator.getConversationDetails(id, { organizationId, ...request.query })
            logger.info('Get conversation details controller returned with success')
            return result
        } catch (error) {
            logger.error(`Failed to get conversation details ${error}`)
            reply.status(500).send({
                message: 'Failed to get conversation details',
                error: error.message
            })
        }
    },

    async getMessageMeta(request, reply) {
        try {
            logger.info('Get message meta controller hit')
            const { id, organizationId } = request.user;
            const conversationMediator = request.server.container.resolve('conversationMediator');

            const result = await conversationMediator.getMessageMeta(id, { organizationId, ...request.query })
            logger.info('Get message meta controller returned with success')
            return result
        } catch (error) {
            logger.error(`Failed to get conversation details ${error}`)
            reply.status(500).send({
                message: 'Failed to get conversation details',
                error: error.message
            })
        }
    }
}

module.exports = conversationController;