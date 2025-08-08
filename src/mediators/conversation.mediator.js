const { logger } = require('../utils/logger');

const createConversationMediator = ({ conversationService, validator }) => {
    return {
        async getMessages(userId, filters) {
            try {
                const advanceSearchFields = ['advanceSearchField', 'fromDate', 'toDate']

                if (!advanceSearchFields.every(field => !filters[field]) && !advanceSearchFields.every(field => filters[field]))
                    throw new Error('Advance search needs complete fields')


                const messages = await conversationService.getMessages(userId, filters)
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
                console.error(error)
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
                const members = await conversationService.getHomePage(userId, data)
                return members;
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
        }

    }
}

module.exports = { createConversationMediator }