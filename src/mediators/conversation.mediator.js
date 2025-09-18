const { logger } = require('../utils/logger');

const createConversationMediator = ({ conversationService, conversationStrategy, aiStrategy, queue }) => {
    return {
        async getMessages(userId, filters) {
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

                return messages;
            } catch (error) {
                logger.error(`Get messages failed: ${error}`);
                throw error;
            }
        },
        async createMessage(userId, data) {
            try {
                const message = await conversationService.createMessage(userId, data)
                return message;
            } catch (error) {
                logger.error(`create messages failed: ${error}`);
                throw error;
            }
        },

        async updateMessage(userId, messageId, data) {
            try {
                const message = await conversationService.updateMessage(userId, messageId, data)
                return message;
            } catch (error) {
                logger.error(`Update message failed: ${error}`);
                throw error;
            }
        },


        async forwardMessage(userId, data) {
            try {
                const message = await conversationService.forwardMessage(userId, data);
                return message;
            } catch (error) {
                logger.error(`Forward message failed: ${error}`);
                throw error;
            }
        },

        async markRead(userId, conversationId) {
            try {
                return await conversationService.markRead(userId, conversationId);
            } catch (error) {
                logger.error(`Delete message failed: ${error}`);
                throw error;
            }
        },

        async addMembers(data) {
            try {
                return await conversationService.addMembers(data);
            } catch (error) {
                logger.error(`Add member(s) failed: ${error}`);
                throw error;
            }
        },

        async toggle(data) {
            try {
                return await conversationService.toggle(data);
            } catch (error) {
                logger.error(`toggle failed: ${error}`);
                throw error;
            }
        },

        async getToggle(data) {
            return await conversationService.getToggle(data);
        },

        async deleteMessage(data) {
            try {
                return await conversationService.deleteMessage(data);
            } catch (error) {
                logger.error(`Delete message failed: ${error}`);
                throw error;
            }
        },

        async createDraft(data) {
            try {
                const message = await conversationService.createDraft(data)
                return message;
            } catch (error) {
                logger.error(`Create draft failed: ${error}`);
                throw error;
            }
        },

        async updateDraft(data) {
            try {
                const message = await conversationService.updateDraft(data)
                return message;
            } catch (error) {
                logger.error(`Update draft failed: ${error}`);
                throw error;
            }
        },

        async createSaved(data) {
            try {
                const message = await conversationService.createSaved(data)
                return message;
            } catch (error) {
                logger.error(`Create Saved failed: ${error}`);
                throw error;
            }
        },

        async updateSaved(userId, data) {
            try {
                const message = await conversationService.updateSaved(userId, data)
                return message;
            } catch (error) {
                logger.error(`Update Saved failed: ${error}`);
                throw error;
            }
        },

        async deleteSaved(data) {
            try {
                const message = await conversationService.deleteSaved(data)
                return message;
            } catch (error) {
                logger.error(`Delete Saved failed: ${error}`);
                throw error;
            }
        },


        // filter can contains conversationId or convsersationId + filter
        async getConversations(userId, filter) {
            try {
                const advanceSearchFields = ['advanceSearchField', 'fromDate', 'toDate']

                if (!advanceSearchFields.every(field => !filter[field]) && !advanceSearchFields.every(field => filter[field])) throw new Error('Advance search needs complete fields')

                const messages = await conversationService.getConversations(userId, filter)
                return messages;
            } catch (error) {
                logger.error(`Get Conversation failed: ${error}`);
                throw error;
            }
        },
        async createConversation(userId, data) {
            try {
                const { type, member } = data;
                if (member?.length <= 0 && type !== 'ideation') throw new Error('Members required to create chat of type other than ideation')
                const conversation = await conversationService.createConversation(userId, data)
                return conversation;
            } catch (error) {
                logger.error(`Create Conversation failed: ${error}`);
                throw error;
            }
        },

        async updateConversation(userId, data) {
            try {
                const conversation = await conversationService.updateConversation(userId, data)
                return conversation;
            } catch (error) {
                logger.error(`Update Conversation failed: ${error}`);
                throw error;
            }
        },

        async getMembers(filter) {
            try {
                const members = await conversationService.getMembers(filter)
                return members;
            } catch (error) {
                logger.error(`Get Conversation failed: ${error}`);
                throw error;
            }
        },

        async getHomePage(userId, data) {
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

                return homeData;

            } catch (error) {
                logger.error(`Get home info failed: ${error}`);
                throw error;
            }
        },

        async createEmoji(data) {
            try {
                return await conversationService.createEmoji(data)
            } catch (error) {
                logger.error(`Craete Emoji failed: ${error}`);
                throw error;
            }
        },

        async getEmojis() {
            try {
                return await conversationService.getEmojis()
            } catch (error) {
                logger.error(`Get Emojis failed: ${error}`);
                throw error;
            }
        },

        async associateMessage(userId, data) {
            try {
                const { associationType } = data;
                if (associationType === 'reaction') data.userId = userId;
                return await conversationService.associateMessage(userId, data)
            } catch (error) {
                logger.error(`Associate message failed: ${error}`);
                throw error;
            }
        },

        async getMedia(userId, data) {
            try {
                return await conversationService.getMedia(userId, data);
            } catch (error) {
                logger.error(`Get media failed: ${error}`);
                throw error;
            }
        },

        async createIdeationMessage(userId, data) {

            const { organizationId, conversationId, io } = data;
            const { AI_USER_ID, AI_DISPLAY_NAME, AI_MESSAGE_PROCESSING_LIMIT } = process.env;
            const { publishToRabbit } = queue;

            //checking if the provided conversation is ideation or not along with fetching it details
            const result = await conversationService.getConversations(userId, { organizationId, conversationId, type: 'ideation' })
            if (result.conversations.length <= 0) throw new Error('No conversation found against the given id')

            //persisting the user's current message
            const msgResult = await conversationService.getMessages(userId, { ...data, limit: AI_MESSAGE_PROCESSING_LIMIT || null, offset: 0, type: null, sortedBy: '-sentAt' })
            const { toggle } = await conversationService.getToggle({ conversationId });

            const messages = [...msgResult?.result]

            if (data.content) {
                const sender = msgResult[0]?.sender;
                const msgMeta = await conversationService.createMessage(userId, { ...data, senderId: userId })
                await publishToRabbit('events', 'service.message', { ...msgMeta.toJSON(), toggle, sender, organizationId })
                messages.push(msgMeta?.toJSON())
            }

            //generating AI responses
            const { title, description } = result.conversations[0];
            const aiInitialMessage = await conversationService.createMessage(userId, { conversationId, organizationId, forwarded: false, content: '', senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })

            io.to(conversationId).emit('service:ideation-message', { ...aiInitialMessage.toJSON(), senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })

            const { generateAIResponse } = aiStrategy;
            const finalResponse = await generateAIResponse({ title, description, messages, io, msgMeta: aiInitialMessage?.toJSON(), responseModel: process.env.CURRENT_MODEL || 'deepSeek' })

            await conversationService.updateMessage(AI_USER_ID, aiInitialMessage.id, { content: finalResponse?.content, conversationId })
            await publishToRabbit('events', 'service.message', { ...finalResponse, toggle, organizationId, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })

            return { ...finalResponse, senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } };

        },

        async summarizeChat(userId, data) {

            const { organizationId, conversationId, io, fromDate, toDate } = data;
            const { AI_USER_ID, AI_DISPLAY_NAME, AI_MESSAGE_PROCESSING_LIMIT } = process.env;

            const result = await conversationService.getConversations(userId, { organizationId, conversationId, type: '' })
            if (result.conversations.length <= 0) throw new Error('No conversation found against the given id')

            const advanceSearchParam = { fromDate: null, toDate: null }
            if (fromDate && toDate) Object.entries({ fromDate, toDate }).forEach(([key, value]) => advanceSearchParam[key] = value)
            //persisting the user's current message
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

            io.to(conversationId).emit('service:summary-message', aiInitialMessage)

            const { generateAIResponse } = aiStrategy;
            const finalResponse = await generateAIResponse({ title, description, messages, io, msgMeta: aiInitialMessage, purpose: 'summary', responseModel: process.env.CURRENT_MODEL || 'deepSeek', advanceSearchParam })

            return { ...finalResponse, senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } };

        },

        async createNewAdmin(userId, data) {
            try {
                return await conversationService.createNewAdmin(userId, data)
            } catch (error) {
                logger.error(`Create new admin failed: ${error}`);
                throw error;
            }
        },

        async removeAdmin(userId, data) {
            try {
                return await conversationService.removeAdmin(userId, data)
            } catch (error) {
                logger.error(`Dismiss an admin failed: ${error}`);
                throw error;
            }
        },

        async removeMember(userId, data) {
            try {
                return await conversationService.removeMember(userId, data)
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
            try {
                return await conversationService.getConversationDetails(userId, data)
            } catch (error) {
                logger.error(`Failed to get conversation ${error}`)
                throw error;
            }
        },

        async getMessageMeta(userId, data) {
            try {
                return await conversationService.getMessageMeta(userId, data)
            } catch (error) {
                logger.error(`Failed to get the message meta ${error}`)
                throw error;
            }
        }

    }
}

module.exports = { createConversationMediator }