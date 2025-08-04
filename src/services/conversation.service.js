require('dotenv').config();

const createConversationService = ({ conversationRepository, models }) => {
    return {
        async getMessages(userId, filters) {
            const { buildQueryConfig, formatResults } = require('../helpers/queryBuilders.helper');
            // const { Message, MessageRead, ConversationParticipant } = models;
            const { limit, offset, type } = filters;
            const { where, include, order } = await buildQueryConfig(userId, filters, models);
            const { rows, count } = await conversationRepository.findMessages(type || 'message', {
                where,
                include,
                limit,
                offset,
                order
            });
            const sent = formatResults(rows, filters);
            return { result: sent, total: Math.ceil(count / limit), page: parseInt(offset / limit) + 1 };
        },

        async createMessage(userId, data) {

            const membersData = await conversationRepository.findMembers(data, limit = null, offset = 0);
            const members = membersData.members;

            if (userId !== process.env.AI_USER_ID && !members.find(member => member.id === userId)) {
                throw new Error('Cannot add message to others\' conversation');
            }
            const messages = await conversationRepository.createMessage(data)
            return messages;
        },

        async updateMessage(userId, messageId, data) {
            return await conversationRepository.updateMessage(userId, messageId, data)
        },

        async deleteMessage(data) {
            const saved = await conversationRepository.deleteMessage(data)
            return saved;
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
            const { userId } = data;

            const membersData = await conversationRepository.findMembers(data, limit = null, offset = 0);
            const members = membersData.members;

            if (!members.find(member => member.id === userId)) {
                throw new Error('Cannot save messages of others\' conversation');
            }

            const saved = await conversationRepository.createSaved(data)
            return saved;
        },

        async updateSaved(userId, data) {
            const { conversationId } = data;

            const membersData = await conversationRepository.findMembers(data);
            const members = membersData.members;

            if (!members.find(member => member.id === userId)) {
                throw new Error('Cannot UPDATE saved messages of others\' conversation');
            }

            return await conversationRepository.updateSaved(data);
        },

        async deleteSaved(data) {
            const saved = await conversationRepository.deleteSaved(data)
            return saved;
        },

        async getConversations(userId, filter) {
            return { ...await conversationRepository.findConversations(userId, filter) }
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
                'conclave': async () => await conversationRepository.createConversation(userId, data),
                'ideation': async () => await conversationRepository.createConversation(userId, data)
            }

            return await action[data.type || 'conclave']();

        },

        async updateConversation(userId, data) {
            const { title, description } = data;

            //  atleast onne field is requried to update
            if (!title && !description) throw new Error('title or description required');

            return await conversationRepository.updateConversation(userId, data);

        },

        // get threads or saved or drafts
        async getHomePage(userId, data) {
            const { filter, limit = 10, offset = 0 } = data;

            if (filter === "threads") return await this.getConversations(userId, data);
            else return await this.getMessages(userId, { ...data, limit, offset, type: filter });
            // const result = await conversationRepository.findMessages(filter, {
            //     where: { userId }
            // });

            // return result;
        },

        async getMembers(filter) {
            return await conversationRepository.findMembers(filter);
        },

        async createEmoji(data) {
            const result = await conversationRepository.createEmoji(data);
            return result.toJSON();
        },

        async getEmojis() {
            const result = await conversationRepository.getEmojis();
            return result;
        },

        async associateMessage(userId, data) {
            const { messageId, conversationId } = data;
            const { ConversationParticipant, Conversation, Message } = models;
            const messageDetails = await Message.findByPk(messageId, {
                include: [
                    { model: Conversation, as: 'conversation', include: [{ model: ConversationParticipant, as: 'members', where: { userId } }] }
                ]
            })

            if (messageDetails.conversation.members[0].userId !== userId || messageDetails.conversation.id !== conversationId) throw new Error('Unauthorized');

            return await conversationRepository.createAssociation({ userId, ...data, associationType: 'reaction' })
        }
    }
}

module.exports = { createConversationService }