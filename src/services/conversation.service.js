require('dotenv').config();

const createConversationService = ({ conversationRepository, models }) => {
    return {
        async getMessages(userId, filters) {
            const { buildQueryConfig, formatResults } = require('../helpers/queryBuilders.helper');
            const { Message, MessageRead, ConversationParticipant } = models;
            const { limit, offset, type } = filters;
            const { where, include } = await buildQueryConfig(userId, filters, { Message, MessageRead, ConversationParticipant });
            const result = await conversationRepository.findMessages(type || 'message', {
                where,
                include,
                limit,
                offset
            });
            const sent = formatResults(result, filters);
            return sent;
        },

        async createMessage(userId, data) {

            const members = await conversationRepository.findMembers(data);
            if (userId !== process.env.AI_USER_ID && !members.find(member => member.id === userId)) {
                console.log('userid ', userId, process.env.AI_USER_ID)
                throw new Error('Cannot add message to others\' conversation');
            }
            const messages = await conversationRepository.createMessage(data)
            return messages;
        },

        async createDraft(data) {

            const members = await conversationRepository.findMembers(data);
            if (!members.find(member => member.id === data.userId)) {
                throw new Error('Cannot add drafts to others\' conversation');
            }
            const draft = await conversationRepository.createDraft(data)
            return draft;

        },
        async createSaved(data) {
            const { userId, messageId } = data;

            const savedMessage = await conversationRepository.findMessages('saved', { where: { messageId } })
            if (savedMessage?.length > 0) throw new Error('Message Already saved');

            const members = await conversationRepository.findMembers(data);
            if (!members.find(member => member.id === userId)) {
                throw new Error('Cannot save messages of others\' conversation');
            }

            const saved = await conversationRepository.createSaved(data)
            return saved;
        },

        async getConversations(userId, conversationId) {
            return await conversationRepository.findConversations(userId, conversationId);
        },

        async createConversation(userId, data) {

            // checking if all members are of the same organization
            const rawMembers = await conversationRepository.findMembers(data) || [];
            const members = new Set(rawMembers.map(ele => ele.id))
            const membersToAdd = data.members;

            if (!membersToAdd.every(mem => members.has(mem.id))) throw new Error("Cannot add members of other organization");

            const action = {
                'dm': async () => {
                    if (membersToAdd.length != 1) throw new Error('DM(s) should contain exactly 2 members, including user')
                    const existingDm = await conversationRepository.checkExistingDM(userId, data.members[0].id);
                    if (existingDm) {
                        throw new Error('A direct message conversation already exists.');
                    }
                    return await conversationRepository.createConversation(userId, data);
                },
                'conclave': async () => await conversationRepository.createConversation(userId, data)
            }

            return await action[data.type || 'conclave']();

        },

        async getMembers(filter) {
            return await conversationRepository.findMembers(filter);
        },
    }
}

module.exports = { createConversationService }