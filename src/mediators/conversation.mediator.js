const { logger } = require('../utils/logger');

const createConversationMediator = ({ conversationService, conversationStrategy, aiStrategy, queue }) => {
    return {
        async getMessages(userId, filters) {
            logger.info('Entering getMessages function');
            try {
                const advanceSearchFields = ['advanceSearchField', 'fromDate', 'toDate']

                if (!advanceSearchFields.every(field => !filters[field]) && !advanceSearchFields.every(field => filters[field]))
                    throw new Error('Advance search needs complete fields')

                const messages = await conversationService.getMessages(userId, filters)

                if (filters.type === 'saved') {
                    // const msgMetas = await conversationService.getMessageMetaInBulk({
                    //     messages: messages.result
                    // });
                    // // Build a dictionary for quick lookup
                    // const metaMap = new Map(msgMetas.map(meta => [meta.id, meta]));
                    // // Merge each message with its corresponding meta
                    // messages.result = messages.result.map(message => ({
                    //     ...message,
                    //     metaData: metaMap.get(message.id) || { unmatched: true }
                    // }));
                    messages.result = await conversationStrategy.associateMessageMetas({ messages: messages.result });
                }

                logger.info('Exiting getMessages function');
                return messages;
            } catch (error) {
                logger.error(`Get messages failed: ${error}`);
                throw error;
            }
        },
        async createMessage(userId, data) {
            logger.info('Entering createMessage function');
            try {
                const message = await conversationService.createMessage(userId, data)
                logger.info('Exiting createMessage function');
                return message;
            } catch (error) {
                logger.error(`create messages failed: ${error}`);
                throw error;
            }
        },

        async updateMessage(userId, messageId, data) {
            logger.info('Entering updateMessage function');
            try {
                const message = await conversationService.updateMessage(userId, messageId, data)
                logger.info('Exiting updateMessage function');
                return message;
            } catch (error) {
                logger.error(`Update message failed: ${error}`);
                throw error;
            }
        },

        async markRead(userId, conversationId) {
            logger.info('Entering markRead function');
            try {
                const result = await conversationService.markRead(userId, conversationId);
                logger.info('Exiting markRead function');
                return result;
            } catch (error) {
                logger.error(`Delete message failed: ${error}`);
                throw error;
            }
        },

        async addMembers(data) {
            logger.info('Entering addMembers function');
            try {
                const result = await conversationService.addMembers(data);
                logger.info('Exiting addMembers function');
                return result;
            } catch (error) {
                logger.error(`Add member(s) failed: ${error}`);
                throw error;
            }
        },

        async toggle(data) {
            logger.info('Entering toggle function');
            try {
                const result = await conversationService.toggle(data);
                logger.info('Exiting toggle function');
                return result;
            } catch (error) {
                logger.error(`toggle failed: ${error}`);
                throw error;
            }
        },

        async getToggle(data) {
            logger.info('Entering getToggle function');
            const result = await conversationService.getToggle(data);
            logger.info('Exiting getToggle function');
            return result;
        },

        async deleteMessage(data) {
            logger.info('Entering deleteMessage function');
            try {
                const result = await conversationService.deleteMessage(data);
                logger.info('Exiting deleteMessage function');
                return result;
            } catch (error) {
                logger.error(`Delete message failed: ${error}`);
                throw error;
            }
        },

        async createDraft(data) {
            logger.info('Entering createDraft function');
            try {
                const message = await conversationService.createDraft(data)
                logger.info('Exiting createDraft function');
                return message;
            } catch (error) {
                logger.error(`Create draft failed: ${error}`);
                throw error;
            }
        },

        async updateDraft(data) {
            logger.info('Entering updateDraft function');
            try {
                const message = await conversationService.updateDraft(data)
                logger.info('Exiting updateDraft function');
                return message;
            } catch (error) {
                logger.error(`Update draft failed: ${error}`);
                throw error;
            }
        },

        async createSaved(data) {
            logger.info('Entering createSaved function');
            try {
                const message = await conversationService.createSaved(data)
                logger.info('Exiting createSaved function');
                return message;
            } catch (error) {
                logger.error(`Create Saved failed: ${error}`);
                throw error;
            }
        },

        async updateSaved(userId, data) {
            logger.info('Entering updateSaved function');
            try {
                const message = await conversationService.updateSaved(userId, data)
                logger.info('Exiting updateSaved function');
                return message;
            } catch (error) {
                logger.error(`Update Saved failed: ${error}`);
                throw error;
            }
        },

        async deleteSaved(data) {
            logger.info('Entering deleteSaved function');
            try {
                const message = await conversationService.deleteSaved(data)
                logger.info('Exiting deleteSaved function');
                return message;
            } catch (error) {
                logger.error(`Delete Saved failed: ${error}`);
                throw error;
            }
        },


        // filter can contains conversationId or convsersationId + filter
        async getConversations(userId, filter) {
            logger.info('Entering getConversations function');
            try {
                const advanceSearchFields = ['advanceSearchField', 'fromDate', 'toDate']

                if (!advanceSearchFields.every(field => !filter[field]) && !advanceSearchFields.every(field => filter[field])) throw new Error('Advance search needs complete fields')

                const messages = await conversationService.getConversations(userId, filter)
                logger.info('Exiting getConversations function');
                return messages;
            } catch (error) {
                logger.error(`Get Conversation failed: ${error}`);
                throw error;
            }
        },
        async createConversation(userId, data) {
            logger.info('Entering createConversation function');
            try {
                const { type, member } = data;
                if (member?.length <= 0 && type !== 'ideation') throw new Error('Members required to create chat of type other than ideation')
                const conversation = await conversationService.createConversation(userId, data)
                logger.info('Exiting createConversation function');
                return conversation;
            } catch (error) {
                logger.error(`Create Conversation failed: ${error}`);
                throw error;
            }
        },

        async updateConversation(userId, data) {
            logger.info('Entering updateConversation function');
            try {
                const conversation = await conversationService.updateConversation(userId, data)
                logger.info('Exiting updateConversation function');
                return conversation;
            } catch (error) {
                logger.error(`Update Conversation failed: ${error}`);
                throw error;
            }
        },

        async getMembers(filter) {
            logger.info('Entering getMembers function');
            try {
                const members = await conversationService.getMembers(filter)
                logger.info('Exiting getMembers function');
                return members;
            } catch (error) {
                logger.error(`Get Conversation failed: ${error}`);
                throw error;
            }
        },

        async getHomePage(userId, data) {
            logger.info('Entering getHomePage function');
            try {
                const homeData = await conversationService.getHomePage(userId, data)

                if (data.filter === 'saved') {
                    // const msgMetas = await conversationService.getMessageMetaInBulk({
                    //     messages: homeData.result
                    // });
                    // // Build a dictionary for quick lookup
                    // const metaMap = new Map(msgMetas.map(meta => [meta.id, meta]));
                    // // Merge each message with its corresponding meta
                    // homeData.result = homeData.result.map(message => ({
                    //     ...message,
                    //     metaData: metaMap.get(message.id) || { unmatched: true }
                    // }));
                    homeData.result = await conversationStrategy.associateMessageMetas({ messages: homeData.result });
                }

                logger.info('Exiting getHomePage function');
                return homeData;

            } catch (error) {
                logger.error(`Get home info failed: ${error}`);
                throw error;
            }
        },

        async createEmoji(data) {
            logger.info('Entering createEmoji function');
            try {
                const result = await conversationService.createEmoji(data);
                logger.info('Exiting createEmoji function');
                return result
            } catch (error) {
                logger.error(`Craete Emoji failed: ${error}`);
                throw error;
            }
        },

        async getEmojis() {
            logger.info('Entering getEmojis function');
            try {
                const result = await conversationService.getEmojis();
                logger.info('Exiting getEmojis function');
                return result
            } catch (error) {
                logger.error(`Get Emojis failed: ${error}`);
                throw error;
            }
        },

        async associateMessage(userId, data) {
            logger.info('Entering associateMessage function');
            try {
                const { associationType } = data;
                if (associationType === 'reaction') data.userId = userId;
                const result = await conversationService.associateMessage(userId, data);
                logger.info('Exiting associateMessage function');
                return result;
            } catch (error) {
                logger.error(`Associate message failed: ${error}`);
                throw error;
            }
        },

        async getMedia(userId, data) {
            logger.info('Entering getMedia function');
            try {
                const result = await conversationService.getMedia(userId, data);
                logger.info('Exiting getMedia function');
                return result;
            } catch (error) {
                logger.error(`Get media failed: ${error}`);
                throw error;
            }
        },

        async createIdeationMessage(userId, data) {
            logger.info('Entering createIdeationMessage function');

            const { organizationId, conversationId, io } = data;
            const { AI_USER_ID, AI_DISPLAY_NAME, AI_MESSAGE_PROCESSING_LIMIT } = process.env;

            logger.debug('checking if the provided conversation is ideation or not along with fetching it details')
            // checking if the provided conversation is ideation or not along with fetching it details
            const result = await conversationService.getConversations(userId, { organizationId, conversationId, type: 'ideation' })
            if (result.conversations.length <= 0) throw new Error('No conversation found against the given id')

            logger.debug("persisting the user's current message")
            const msgResult = await conversationService.getMessages(userId, { ...data, limit: AI_MESSAGE_PROCESSING_LIMIT || null, offset: 0, type: null, sortedBy: '-sentAt' })

            const messages = [...msgResult?.result]

            logger.warn('Message is not sent to Arcana')
            // removed sending message to Arcana as instructed
            // if (data.content) {
            //     const sender = msgResult[0]?.sender;
            //     const msgMeta = await conversationService.createMessage(userId, { ...data, senderId: userId })
            //     await publishToRabbit('events', 'service.message', { ...msgMeta.toJSON(), toggle, sender, organizationId })
            //     messages.push(msgMeta?.toJSON())
            // }

            //generating AI responses
            const { title, description } = result.conversations[0];
            const aiInitialMessage = await conversationService.createMessage(userId, { conversationId, organizationId, forwarded: false, content: '', senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })
            logger.debug('Creating message instance in the database, broadcasting the message without content')

            io.to(conversationId).emit('service:ideation-message', { ...aiInitialMessage.toJSON(), senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })

            const { generateAIResponse } = aiStrategy;
            const finalResponse = await generateAIResponse({ title, description, messages, io, msgMeta: aiInitialMessage?.toJSON(), responseModel: process.env.CURRENT_MODEL || 'deepSeek' })

            logger.debug('Saving the update message content in the database')
            await conversationService.updateMessage(AI_USER_ID, aiInitialMessage.id, { content: finalResponse?.content, conversationId })
            // removed sending message to Arcana as instructed
            // await publishToRabbit('events', 'service.message', { ...finalResponse, toggle, organizationId, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })

            logger.info('Exiting createIdeationMessage function');
            return { ...finalResponse, senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } };

        },

        async summarizeChat(userId, data) {
            logger.info('Entering summarizeChat function');

            const { organizationId, conversationId, io, fromDate, toDate } = data;
            const { AI_USER_ID, AI_DISPLAY_NAME, AI_MESSAGE_PROCESSING_LIMIT } = process.env;

            const result = await conversationService.getConversations(userId, { organizationId, conversationId, type: '' })
            if (result.conversations.length <= 0) throw new Error('No conversation found against the given id')
            logger.debug('Conversation found')

            const advanceSearchParam = { fromDate: null, toDate: null }
            if (fromDate && toDate) Object.entries({ fromDate, toDate }).forEach(([key, value]) => advanceSearchParam[key] = value)
            //persisting the user's current message

            logger.debug(`Getting ${AI_MESSAGE_PROCESSING_LIMIT || ' all '} messages of the conversation`)
            const msgResult = await conversationService.getMessages(userId, { ...data, limit: AI_MESSAGE_PROCESSING_LIMIT || null, offset: 0, type: null, sortedBy: '-sentAt' })
            const messages = [...msgResult?.result]

            //generating AI responses
            const { title, description } = result.conversations[0];
            const aiInitialMessage = {
                conversationId,
                id: null,
                senderId: AI_USER_ID,
                sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME }
            }

            logger.debug('Broadcasting the first message of summary')
            io.to(conversationId).emit('service:summary-message', aiInitialMessage)

            const { generateAIResponse } = aiStrategy;
            const finalResponse = await generateAIResponse({ title, description, messages, io, msgMeta: aiInitialMessage, purpose: 'summary', responseModel: process.env.CURRENT_MODEL || 'deepSeek', advanceSearchParam })

            logger.info('Exiting summarizeChat function');
            return { ...finalResponse, senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } };

        },

        async createNewAdmin(userId, data) {
            logger.info('Entering createNewAdmin function');
            try {
                const result = await conversationService.createNewAdmin(userId, data);
                logger.info('Exiting createNewAdmin function');
                return result
            } catch (error) {
                logger.error(`Create new admin failed: ${error}`);
                throw error;
            }
        },

        async removeAdmin(userId, data) {
            logger.info('Entering removeAdmin function');
            try {
                const result = await conversationService.removeAdmin(userId, data);
                logger.info('Exiting removeAdmin function');
                return result
            } catch (error) {
                logger.error(`Dismiss an admin failed: ${error}`);
                throw error;
            }
        },

        async removeMember(userId, data) {
            logger.info('Entering removeMember function');
            try {
                const result = await conversationService.removeMember(userId, data);
                logger.info('Exiting removeMember function');
                return result
            } catch (error) {
                logger.error(`Member remove failed: ${error}`);
                throw error;
            }
        },

        async leaveConversation(userId, data) {
            try {
                return await conversationService.leaveConversation(userId, data)
            } catch (error) {
                logger.error(`Leave conversation failed: ${error}`);
                throw error;
            }
        },

        async getConversationDetails(userId, data) {
            logger.info('Entering getConversationDetails function');
            try {
                const result = await conversationService.getConversationDetails(userId, data);
                logger.info('Exiting getConversationDetails function');
                return result
            } catch (error) {
                logger.error(`Failed to get conversation ${error}`)
                throw error;
            }
        },

        async getMessageMeta(userId, data) {
            logger.info('Entering getMessageMeta function');
            try {
                const result = await conversationService.getMessageMeta(userId, data);
                logger.info('Exiting getMessageMeta function');
                return result
            } catch (error) {
                logger.error(`Failed to get the message meta ${error}`)
                throw error;
            }
        }

    }
}

module.exports = { createConversationMediator }