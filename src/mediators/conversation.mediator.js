const { logger } = require('../utils/logger');

const createConversationMediator = ({ conversationService, validator }) => {
    return {
        async getMessages(userId, filters) {
            try {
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
                logger.error(`Get messages failed: ${error}`);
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

        async getConversations(userId, conversationId) {
            try {
                const messages = await conversationService.getConversations(userId, conversationId)
                return messages;
            } catch (error) {
                logger.error(`Get Conversation failed: ${error}`);
                throw error;
            }
        },
        async createConversation(userId, data) {
            try {
                const conversation = await conversationService.createConversation(userId, data)
                return conversation;
            } catch (error) {
                logger.error(`Get Conversation failed: ${error}`);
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
        }
    }
}

    module.exports = { createConversationMediator }