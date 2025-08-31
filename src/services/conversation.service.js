require('dotenv').config();

const createConversationService = ({ conversationRepository, models, queue }) => {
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
            const sent = formatResults(rows, filters) || [];
            return { result: sent, total: Math.ceil(count / limit), page: parseInt(offset / limit) + 1 };

        },

        async createMessage(userId, data) {

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (userId !== process.env.AI_USER_ID && !members.find(member => member.id === userId)) {
                throw new Error('Cannot add message to others\' conversation');
            }

            const { conversationId } = data;
            const draft = await models.Drafts.findOne({
                where: {
                    userId, conversationId
                }
            })

            if (draft) {
                try {
                    const { getDatabase } = require('../config/database.config');
                    const sequelize = getDatabase('read');
                    const t = await sequelize.transaction();

                    await models.Drafts.destroy({
                        where: {
                            userId, conversationId
                        }
                    }, { transaction: t })

                    await conversationRepository.deleteMessage({ messageId: draft.messageId, userId })

                    await t.commit();
                    // message = await conversationRepository.updateMessage(userId, draft.messageId, { sentAt: new Date(), conversationId, ...data }, { transaction: t, isNew: true })
                } catch (error) {
                    await t.rollback();
                    throw error;
                }

            }

            const message = await conversationRepository.createMessage(userId, data)

            const { publishToRabbit } = queue;
            await publishToRabbit('events', 'service:notification.message', { ...message.toJSON(), ...data })

            return message;
        },

        async updateMessage(userId, messageId, data) {
            return await conversationRepository.updateMessage(userId, messageId, data)
        },

        async addMembers(data) {
            return await conversationRepository.addMembers(data)
        },

        async deleteMessage(data) {
            const saved = await conversationRepository.deleteMessage(data)
            return saved;
        },

        async markRead(userId, conversationId) {
            const conversation = await models.Conversation.findOne({
                where: {
                    id: conversationId
                }
            });

            if (!conversation) throw new Error("Conversation not found");

            const messages = await models.Message.findAll({
                where: {
                    conversationId: conversationId
                },
                include: [{
                    model: models.MessageRead,
                    where: {
                        readAt: null
                    },
                    // required: true 
                }]
            });

            if (messages.length === 0) throw new Error("Messages not found");

            return await conversationRepository.markRead(userId, messages);
        },

        async createDraft(data) {

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            const currentUser = members.find(member => member.id === data.userId);
            if (!currentUser) {
                throw new Error('Cannot add drafts to others\' conversation');
            }
            const sender = { id: data.userId, displayName: currentUser.displayName }
            const draft = await conversationRepository.createDraft({ ...data, sender, senderId: data.userId, sentAt: null })
            return draft;

        },

        async updateDraft(data) {

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (!members.find(member => member.id === data.userId)) {
                throw new Error('Cannot add drafts to others\' conversation');
            }
            const draft = await conversationRepository.updateDraft(data)
            return draft;

        },

        async toggle(data) {

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (!members.find(member => member.id === data.userId)) {
                throw new Error('Cannot add drafts to others\' conversation');
            }

            return await conversationRepository.toggle(data);

        },

        async createSaved(data) {
            const { userId } = data;

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (!members.find(member => member.id === userId)) {
                throw new Error('Cannot save messages of others\' conversation');
            }

            const saved = await conversationRepository.createSaved(data)
            return saved;
        },

        async updateSaved(userId, data) {
            const { conversationId } = data;

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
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
            const result = await conversationRepository.findConversations(userId, filter);
            const conversations = result?.conversations?.map(conv => conv.id) || []
            const unreadMsgs = await conversationRepository.countUnreadMessages(userId, { conversations })
            const lastMessages = await conversationRepository.findLastMessages({ conversations })

            const unreadMap = unreadMsgs.reduce((acc, item) => {
                const { conversationId, unreadCount } = item.toJSON();
                acc[conversationId] = unreadCount;
                return acc;
            }, {});

            const lastMessageMap = lastMessages.reduce((acc, item) => {
                const { conversationId, content } = item;
                if (!acc[conversationId]) acc[conversationId] = {}
                acc[conversationId].lastMessage = content;
                return acc;
            }, {});


            // Merge unread counts into conversations
            const finalResult = result.conversations.map(conv => ({
                ...conv, // or spread directly if it's plain object already
                unreadCount: unreadMap[conv.id] || 0,
                lastMessage: lastMessageMap[conv.id]?.lastMessage || ''
            }));

            return { ...result, conversations: finalResult }
        },

        async getToggle(filter) {
            return await conversationRepository.findToggle(filter);
        },

        async createConversation(userId, data) {

            // checking if all members are of the same organization
            const rawMembers = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 }) || [];
            const members = new Set(rawMembers.members.map(ele => ele.id))
            const membersToAdd = data.members;

            if (data.type !== 'ideation' && !membersToAdd.every(mem => members.has(mem.id))) throw new Error("Cannot add members of other organization");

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
            const { filter = 'threads', limit = 10, offset = 0, sortedBy } = data;

            const filterActions = {
                'threads': async () => {
                    if (!limit) return await this.getConversations(userId, data)
                    else {
                        const rawDataConclave = await this.getConversations(userId, { ...data, type: 'conclave', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })
                        const rawDataIdeation = await this.getConversations(userId, { ...data, type: 'ideation', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })

                        const conversations = [...rawDataConclave?.conversations, ...rawDataIdeation?.conversations]

                        return { conversations, total: 1, page: 1 }
                    }
                },
                'media': async () => await this.getMedia(userId, data),
                'savedAndDrafts': async () => await this.getMessages(userId, { ...data, limit, offset, type: filter })
            }


            return await filterActions[filter === 'saved' || filter === 'drafts' ? 'savedAndDrafts' : filter]()
        },

        async getMembers(filter) {
            return await conversationRepository.findMembers({ ...filter });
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
        },

        async getMedia(userId, data) {

            const membersData = await conversationRepository.findMembers({ ...data, searchParam: null, advanceSearchField: null, limit: null, offset: 0 });
            const members = membersData.members;

            if (!members.find(member => member.id === userId)) {
                throw new Error('Cannot get media of others\' conversation');
            }

            return await conversationRepository.getMedia(userId, data);
        },

        async createNewAdmin(userId, data) {
            const { adminRights } = require('../helpers/validation.helper');

            const { newAdminId } = data;

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            adminRights(userId, newAdminId, members);

            const result = await conversationRepository.createNewAdmin(data);
            return result === 1 ? members.find(member => member.id === newAdminId).toJSON() : "No record updated";

        },

        async removeAdmin(userId, data) {
            const { adminRights } = require('../helpers/validation.helper');
            const { adminId } = data;

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            adminRights(userId, adminId, members);

            const result = await conversationRepository.removeAdmin(data);
            return result === 1 ? members.find(member => member.id === adminId).toJSON() : "No record updated";

        },

        async removeMember(userId, data) {
            const { adminRights } = require('../helpers/validation.helper');
            const { memberId } = data;

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            adminRights(userId, memberId, members)

            const result = await conversationRepository.removeMember(data);
            return result === 1 ? members.find(member => member.id === memberId).toJSON() : "No record updated";

        },

        async leaveConversation(userId, data) {
            const { memberId } = data;

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            // if memberId exists this means that the admin who created the group is leaving and he is selecting other member to give rights
            const userExists = memberId ? ([userId, memberId].some(id => !members.some(m => m.id === id))) : !members.find(member => member.id === userId);

            if (userExists) throw new Error('User(s) is not is this conversation')
            if (members[0].conversations[0].createdBy === userId && !memberId) throw new Error('The conversation is created by you, make someone admin before leaving')

            return await conversationRepository.leaveConversation({ userId, ...data });
        },

        async getConversationDetails(userId, data) {
            return conversationRepository.getConversationDetails(userId, data)
        },

        async getMessageMeta(userId, data) {

            const { Op } = require('sequelize')
            const { messageId, messageDetails } = data;
            let message = {}

            if (!messageDetails) {
                const { rows } = await conversationRepository.findMessages('message', { where: { id: messageId } })

                if (!rows || rows.length <= 0) throw new Error("No such message found");
                message = rows[0].toJSON();
            }
            else message = { ...messageDetails }

            const result = await conversationRepository.findMessageMeta({ messageObject: message, relativeField: 'sentAt' })

            return messageDetails ? { offset: result } : { offset: result, ...message };
        },

        async getMessageMetaInBulk({ messages }) {
            return await conversationRepository.getMessageMetaInBulk({ messages })
        }
    }
}

module.exports = { createConversationService }