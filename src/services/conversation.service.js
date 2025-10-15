require('dotenv').config();

const createConversationService = container => {
    const { conversationRepository, conversationStrategy, models, queue } = container.resolveAll();
    const { logger } = container.resolve('logger');
    const { replicaModels } = models;
    const conversationService = {
        async getMessages(userId, filters) {
            logger.info('Service: Entering getMessages function');
            const { buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { formatResults } = require('../helpers/formatter.helper');
            // const { Message, MessageRead, ConversationParticipant } = replicaModels;
            const { limit, offset, type } = filters;
            const { where, include, order } = await buildQueryConfig(userId, filters, replicaModels);
            const { rows, parentMessage, reaction, count, savedMessages } = await conversationRepository.findMessages(type || 'message', {
                where,
                include,
                limit,
                offset,
                order,
                userId
            });

            const sent = formatResults({ messages: rows, parentMessage, reaction, savedMessages }, filters)();
            logger.info('Service: Exiting getMessages function');
            return { result: sent, total: Math.ceil(count / limit), page: parseInt(offset / limit) + 1 };

        },

        async createMessage(userId, data) {
            logger.info('Entering createMessage function');

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (userId !== process.env.AI_USER_ID && !members.find(member => member.id === userId)) {
                throw new Error('Cannot add message to others\' conversation');
            }

            const { conversationId } = data;
            const { rows } = await conversationRepository.findMessages('drafts', {
                where: {
                    userId, conversationId
                }
            })

            if (rows && rows.length > 0) {
                const [{ messageId }] = rows
                await conversationRepository.clearDraftAndCreate(userId, { ...data, messageId })
            }

            const messages = await conversationRepository.createMessage(userId, data)

            // const { publishToRabbit } = queue;
            // await publishToRabbit('events', 'service:notification.message', messages)

            logger.info('Exiting createMessage function');
            return messages;
        },

        async updateMessage(userId, messageId, data) {
            logger.info('Entering updateMessage function');
            const result = await conversationRepository.updateMessage(userId, messageId, data);
            logger.info('Exiting updateMessage function');
            return result
        },

        async forwardMessage(userId, data) {
            const { messageId, conversationId } = data; //both messageId and conversationId are arrays
            const { rows } = await conversationRepository.findMessages('message', {
                userId,
                where: {
                    id: messageId
                },
                include: [{ model: replicaModels.MessageAttachment, as: 'attachments' }]
            });

            // const messageConversations = rows.map(row => row.conversationId);
            const membersData = await conversationRepository.findMembers({ userId, ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (userId !== process.env.AI_USER_ID && !members.find(member => member.id === userId)) {
                throw new Error('Cannot add message to others\' conversation');
            }

            // const forwardedMessages = rows.map(row => ({
            //     forwarded: userId !== row.senderId,
            //     originalMessageId: row.id,
            //     senderId: userId,
            //     content: row.content,
            //     attachments: row.attachments || []
            // }));
            const payloads = conversationId.flatMap(c =>
                rows.map(row => {
                    const attachments = row.attachments?.map(attachment => {
                        const { id, ...other } = attachment.toJSON()
                        // console.table(other)
                        return other;
                    }) || [];

                    return {
                        forwarded: userId === row.senderId ? false : true,
                        originalMessageId: row.id,
                        senderId: userId,
                        content: row.content,
                        attachments,
                        conversationId: c,
                        parentMessageId: null // explicitly setting parentMessageId to null for forwarded messages
                    }
                })
            );

            const result = [];
            const { publishToRabbit } = queue;

            for (const data of payloads) {
                const message = await conversationRepository.createMessage(userId, data);

                await publishToRabbit('events', 'service:notification.message', message);
                result.push(message);
            }

            return result;;
        },

        async addMembers(data) {
            logger.info('Entering addMembers function');
            const result = await conversationRepository.addMembers(data);
            logger.info('Exiting addMembers function');
            return result
        },

        async deleteMessage(data) {
            logger.info('Entering deleteMessage function');
            const deletedMessage = await conversationRepository.deleteMessage(data);

            // currently broadcasting event here
            logger.warn('Broadcasting messageDeleted event from service, should be somewhere else');
            const io = container.resolve('io');
            const msgMeta = deletedMessage?.toJSON()

            if (msgMeta)
                io.to(msgMeta.conversationId).emit('service:delete-message', { messageId: msgMeta.id, conversationId: msgMeta.conversationId });

            logger.info('Exiting deleteMessage function');
            return deletedMessage;
        },

        async markRead(userId, conversationId) {
            logger.info('Entering markRead function');
            const conversation = await replicaModels.Conversation.findOne({
                where: {
                    id: conversationId
                }
            });

            if (!conversation) throw new Error("Conversation not found");

            const messages = await replicaModels.Message.findAll({
                where: {
                    conversationId: conversationId
                },
                include: [{
                    model: replicaModels.MessageRead,
                    where: {
                        readAt: null
                    },
                    // required: true 
                }]
            });

            if (messages.length === 0) throw new Error("Messages not found");

            const result = await conversationRepository.markRead(userId, messages);
            logger.info('Exiting markRead function');
            return result;
        },

        async createDraft(data) {
            logger.info('Entering createDraft function');

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            const currentUser = members.find(member => member.id === data.userId);
            if (!currentUser) {
                throw new Error('Cannot add drafts to others\' conversation');
            }
            const sender = { id: data.userId, displayName: currentUser.displayName }
            const draft = await conversationRepository.createDraft({ ...data, sender, senderId: data.userId, sentAt: null });
            logger.info('Exiting createDraft function');
            return draft;

        },

        async createPinMessage(data) {
            logger.info('Service: createPinMessage started');
            const result = await conversationRepository.createPinMessage(data);
            logger.info('Service: createPinMessage ended');
            return result;
        },

        async getPinMessages(filter) {
            logger.info('Service: getPinMessages started');
            const result = await conversationRepository.getPinMessages(filter);
            logger.info('Service: getPinMessages ended');
            return result;
        },

        async unPinMessage(data) {
            logger.info('Service: unPinMessage started');
            const result = await conversationRepository.unPinMessage(data);
            logger.info('Service: unPinMessage ended');
            return result;
        },

        async deleteDraft(data) {
            logger.info('conversation.service: deleteDraft started');
            const result = await conversationRepository.deleteDraft(data);
            logger.info('conversation.service: deleteDraft ended');
            return result;
        },

        async updateDraft(data) {
            logger.info('Entering updateDraft function');

            const draft = await conversationRepository.updateDraft(data);
            logger.info('Exiting updateDraft function');
            return draft;

        },

        async toggle(data) {
            logger.info('Entering toggle function');

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (!members.find(member => member.id === data.userId)) {
                throw new Error('Cannot add drafts to others\' conversation');
            }

            const result = await conversationRepository.toggle(data);
            logger.info('Exiting toggle function');
            return result;
        },

        async createSaved(data) {
            logger.info('Entering createSaved function');
            const { userId } = data;

            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            if (!members.find(member => member.id === userId)) {
                throw new Error('Cannot save messages of others\' conversation');
            }

            const saved = await conversationRepository.createSaved(data);
            logger.info('Exiting createSaved function');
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
            logger.info('Entering getConversations function');
            const result = await conversationRepository.findConversations(userId, filter);
            const conversations = result?.conversations?.map(conv => conv.id) || []
            const unreadMsgs = await conversationRepository.countUnreadMessages(userId, { conversations })
            const lastMessages = await conversationRepository.findLastMessages({ conversations })

            // const unreadMap = unreadMsgs.reduce((acc, item) => {
            //     const { conversationId, unreadCount } = item.toJSON();
            //     acc[conversationId] = unreadCount;
            //     return acc;
            // }, {});

            // // Merge unread counts into conversations
            // const finalResult = result.conversations.map(conv => ({
            //     ...conv, // or spread directly if it's plain object already
            //     unreadCount: unreadMap[conv.id] || 0
            // }));
            const { formatResults } = require('../helpers/formatter.helper');
            const finalResult = formatResults({ unreadMsgs, lastMessages, conversations: result.conversations }, { type: 'unread-with-conversation' })()
            logger.info('Exiting getConversations function');
            return { ...result, conversations: finalResult }
        },

        async getToggle(filter) {
            return await conversationRepository.findToggle(filter);
        },

        async createConversation(userId, data) {
            logger.info('Entering createConversation function');

            // // checking if all members are of the same organization
            // const rawMembers = await conversationRepository.findMembers({ ...data, limit: null }) || [];
            // const members = new Set(rawMembers.members.map(ele => ele.id))
            // const membersToAdd = data.members;

            // if (data.type !== 'ideation' && !membersToAdd.every(mem => members.has(mem.id))) throw new Error("Cannot add members of other organization");

            // const action = {
            //     'dm': async () => {
            //         if (membersToAdd.length != 1) throw new Error('DM(s) should contain exactly 2 members, including user')
            //         const existingDm = await conversationRepository.checkExistingDM(userId, data.members[0].id);
            //         if (existingDm) {
            //             throw new Error('A direct message conversation already exists.');
            //         }
            //         return await conversationRepository.createConversation(userId, data);
            //     },
            //     'conclave': async () => await conversationRepository.createConversation(userId, data),
            //     'ideation': async () => await conversationRepository.createConversation(userId, data)
            // }

            const params = { userId, data }
            await conversationStrategy.validateParticipation(params)
            const action = await conversationStrategy.createConversation(params)
            const result = await action[data.type || 'conclave']();
            logger.info('Exiting createConversation function');
            return result;

        },

        async updateConversation(userId, data) {
            const { title, description } = data;

            //  atleast onne field is requried to update
            if (!title && !description) throw new Error('title or description required');

            return await conversationRepository.updateConversation(userId, data);

        },

        // get threads or saved or drafts
        async getHomePage(userId, data) {
            logger.info('Entering getHomePage function');

            const { filter = 'threads' } = data;
            // const { filter = 'threads', limit = 10, offset = 0, sortedBy } = data;
            // const filterActions = {
            //     'threads': async () => {
            //         if (!limit) return await this.getConversations(userId, data)
            //         else {
            //             const rawDataConclave = await this.getConversations(userId, { ...data, type: 'conclave', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })
            //             const rawDataIdeation = await this.getConversations(userId, { ...data, type: 'ideation', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })

            //             const conversations = [...rawDataConclave?.conversations, ...rawDataIdeation?.conversations]

            //             return { conversations, total: 1, page: 1 }
            //         }
            //     },
            //     'media': async () => await this.getMedia(userId, data),
            //     'savedAndDrafts': async () => await this.getMessages(userId, { ...data, limit, offset, type: filter })
            // }
            const filterActions = await conversationStrategy.getHomePage({ data, userId });
            const result = await filterActions[filter === 'saved' || filter === 'drafts' ? 'savedAndDrafts' : filter]()
            logger.info('Exiting getHomePage function');
            return result;
        },

        async getMembers(filter) {
            return await conversationRepository.findMembers({ ...filter });
        },

        async createEmoji(data) {
            const result = await conversationRepository.createEmoji(data);
            return result.toJSON();
        },

        async getEmojis(data = {}) {
            logger.info('Service: Entering getEmojis function');
            const result = await conversationRepository.getEmojis(data);
            logger.info('Service: Exiting getEmojis function');
            return result;
        },

        async associateMessage(userId, data) {
            // const { messageId, conversationId } = data;
            // const { ConversationParticipant, Conversation, Message } = replicaModels;
            // const { rows } = await conversationRepository.findMessages('message', {
            //     include: [
            //         { model: Conversation, as: 'conversation', include: [{ model: ConversationParticipant, as: 'members', where: { userId } }] }
            //     ],
            //     where: { id: messageId }
            // })
            // if (!rows || rows.length <= 0) throw new Error('Corresponding message not found')

            // const messageDetails = rows[0];

            // if (messageDetails.conversation.members[0].userId !== userId || messageDetails.conversation.id !== conversationId) throw new Error('Unauthorized');
            logger.debug('Assocaiting message to the user')

            logger.debug('Validating the message against ' + userId + ' of type reaction')
            await conversationStrategy.validateAssociation({ ...data, userId });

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
            logger.info('In the create new admin of the service')
            const { newAdminId } = data;

            // adminRights(userId, newAdminId, members);
            logger.debug('validating the request for creating new admin')
            const members = await conversationStrategy.validateAndGiveMembers({ userId, memberId: newAdminId, ...data });
            logger.debug('Updating member status')
            const updatedMember = await conversationStrategy.createNewAdmin({ ...data, members, newAdminId });

            // const updatedMember = members.find(member => member.id === newAdminId).toJSON();
            // const { joinedAt, role } = updatedMember.conversations?.[0]?.['conversation-participant']
            // if (role === 'admin') return { message: 'User already admin' };

            // const result = await conversationRepository.createNewAdmin(data);

            const { id, displayName, avatarUrl, bio, joinedAt } = updatedMember;

            logger.info('Craeted admin successfully, returning from service')
            return { message: 'Admin creation successful', details: { id, displayName, avatarUrl, bio, joinedAt } }

        },

        async removeAdmin(userId, data) {
            logger.debug('In the remove admin function of the service')
            const { adminId } = data;

            // const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            // const members = membersData.members;

            // adminRights(userId, adminId, members);

            logger.debug('validating the request for creating new admin')
            const members = await conversationStrategy.validateAndGiveMembers({ userId, memberId: adminId, ...data });
            logger.debug('calling repo to remove admin')
            const adminToRemove = await conversationStrategy.removeAdmin({ members, ...data });
            const { id, displayName, avatarUrl, bio, joinedAt } = adminToRemove;

            // const adminToRemove = members.find(member => member.id === adminId).toJSON()
            // const { id, displayName, avatarUrl, bio } = adminToRemove;
            // const { joinedAt, role } = adminToRemove.conversations?.[0]?.['conversation-participant'];

            // if (role === 'member') return { message: 'User to remove has not admin previliges' }

            // const result = await conversationRepository.removeAdmin(data);
            logger.info(`Admin ${displayName} removed successfully, exiting service`)
            return { message: 'Admin removed successfull', details: { id, displayName, avatarUrl, bio, joinedAt } }

        },

        async removeMember(userId, data) {
            const { memberId, conversationId } = data;
            logger.info('In the remove member of the service')

            // const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            // const members = membersData.members;

            // adminRights(userId, memberId, members)
            logger.debug('Finding the conversation details')
            const conversationMeta = await conversationRepository.findConversations(userId, { conversationId, limit: null, offset: 0 })
            const [conversation] = conversationMeta.conversations;

            const members = await conversationStrategy.validateAndGiveMembers({ userId, memberId, ...data, conversation });

            // const memberToRemove = members.find(member => member.id === memberId).toJSON()
            // const { id, displayName, avatarUrl, bio } = memberToRemove;
            // const { joinedAt } = memberToRemove.conversations?.[0]?.['conversation-participant'];


            // const result = await conversationRepository.removeMember(data);
            const memberToRemove = await conversationStrategy.removeMember({ ...data, members });
            const { id, displayName, avatarUrl, bio, joinedAt } = memberToRemove;
            logger.info(`Member ${displayName} removed successfully, leaving the service`)
            return {
                message: 'Member removed successfully', details: {
                    id, displayName, avatarUrl, bio, joinedAt, leftAt: new Date().toISOString()
                }
            }

        },

        // async leaveConversation(userId, data) {
        //     const { memberId, conversationId } = data;

        //     const { conversations } = await conversationRepository.findConversations(userId, { conversationId })
        //     if (!conversations || conversations.length <= 0) throw new Error("Conversation not found!");

        //     const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
        //     const members = membersData.members;

        //     // if the AI user and the original admin remains and original admin is leaving
        //     if (members.length === 2) return await conversationRepository.deleteConversation({ conversationId });

        //     const isCreator = conversations[0].createdBy === userId; 

        //     if (isCreator && !memberId) throw new Error('The conversation is created by you, make someone admin before leaving')
        //     if (isCreator && memberId && (memberId === userId || memberId === process.env.AI_USER_ID)) throw new Error('Provide valid user for admin!');


        //     // if memberId exists this means that the admin who created the group is leaving and he is selecting other member to give rights
        //     const userExists = isCreator && memberId ? ([userId, memberId].some(id => !members.some(m => m.id === id))) : !members.find(member => member.id === userId);
        //     if (userExists) throw new Error('User(s) is not is this conversation');

        //     return await conversationRepository.leaveConversation({ userId, ...data, isCreator });
        // },

        async leaveConversation(userId, data) {
            logger.info('Repository: Entering leaveConversation function');
            const { memberId, conversationId } = data;
            const { getDatabase } = container.resolve('database');
            const sequelize = getDatabase('write')
            const { Op } = require('sequelize');

            const { conversations } = await conversationRepository.findConversations(userId, { conversationId });
            if (!conversations?.length) throw new Error("Conversation not found!");

            const { members } = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });

            const isCreator = conversations[0].createdBy === userId;
            logger.debug(isCreator ? 'User is the creator, admin id is required' : 'User is not the creator, admin id not required')

            const t = await sequelize.transaction();

            const rules = {
                onlyTwoMembers: {
                    condition: () => members.length <= 3,
                    action: async () => {
                        await conversationRepository.unPinMessage({ conversationId, messageId: { [Op.ne]: null }, transaction: t })
                        return await conversationRepository.deleteConversation({ conversationId, transaction: t })
                    },
                },
                creatorLeavingWithoutAdmin: {
                    condition: () => isCreator && !memberId,
                    error: "You created this conversation, assign a new admin before leaving",
                },
                invalidAdminAssignment: {
                    condition: () => isCreator && memberId && [userId, process.env.AI_USER_ID].includes(memberId),
                    error: "Provide a valid member to assign as admin",
                },
                invalidUserCheck: {
                    condition: () =>
                        isCreator && memberId
                            ? [userId, memberId].some(id => !members.some(m => m.id === id))
                            : !members.some(m => m.id === userId),
                    error: "User(s) not found in this conversation",
                },
                default: {
                    condition: () => true, // always runs if no other matched
                    action: () => conversationRepository.leaveConversation({ userId, ...data, isCreator, transaction: t }),
                },
            };

            try {
                // Find first matching rule
                const matchedRule = Object.values(rules).find(rule => rule.condition());

                if (matchedRule.error) throw new Error(matchedRule.error);


                await conversationRepository.deleteDraft({ userId, conversationId: [conversationId], transaction: t })
                await conversationRepository.deleteSavedConversation({ userId, conversationId, transaction: t })

                const result = await matchedRule.action();

                await t.commit();

                logger.info('Repository: Exiting leaveConversation function');
                return result;

            } catch (error) {
                logger.error('Failder to leave the conversation ' + error)
                await t.rollback()
            }

        },


        async getConversationDetails(userId, data) {
            return conversationRepository.getConversationDetails(userId, data)
        },

        async getMessageMeta(userId, data) {

            const { messageId, messageDetails } = data;

            // if (!messageDetails) {
            //     const { rows } = await conversationRepository.findMessages('message', { where: { id: messageId } })

            //     if (!rows || rows.length <= 0) throw new Error("No such message found");
            //     message = rows[0].toJSON();
            // }
            // else message = { ...messageDetails }
            const message = await conversationStrategy.getMessageForMeta({ messageId, messageDetails, findMessages: conversationRepository.findMessages })

            const result = await conversationRepository.findMessageMeta({ messageObject: message, relativeField: 'sentAt' })

            return messageDetails ? { offset: result } : { offset: result, ...message };
        },

        async getMessageMetaInBulk({ messages }) {
            return await conversationRepository.getMessageMetaInBulk({ messages })
        },

        async getActiveMembers(data) {
            logger.info('conversation.service: getActiveMembers started')
            const { conversationId, organizationId } = data;
            if (!conversationId || !organizationId) throw new Error('Conversation Id and organization id is required to fetch active members')

            const { cache } = container.resolve('cache');
            const activeMembersKey = `conversation:${conversationId}:activeMembers`;
            const allMembersKey = `conversation:${conversationId}:allMembers`;
            const beatsKey = `conversation:${conversationId}:incomingBeats`;

            logger.debug('Fetching all members to ensure they are in cache')
            const allMembers = await conversationService.getAllMembers(data)

            const activeMembers = await cache.intersectSet([beatsKey, allMembersKey])
            logger.debug(`Found ${activeMembers?.length} active members`)
            // const activeMembers = await cache.getSet(activeMembersKey);
            await cache.replaceSetSafe(activeMembersKey, activeMembers, process.env.ACTIVE_MEMBERS_TTL || 5)
            logger.info('conversation.service: getActiveMembers ended')
            return activeMembers || []
        },

        async getAllMembers(data) {
            logger.info('conversation.service: getAllMembers started')
            const { conversationId, organizationId } = data;
            if (!conversationId) throw new Error('No conversation ID found for getting all members')
            if (!organizationId) throw new Error('No organization ID found for getting all members')

            const cacheKey = `conversation:${conversationId}:allMembers`;
            const { cache } = container.resolve('cache');
            let members = await cache.getSet(cacheKey);

            if (!members || members.length <= 0) {
                logger.debug('Found no members in cache, polling the database')
                const membersMeta = await conversationRepository.findMembers({ conversationId, organizationId, limit: null, offset: 0 })
                members = membersMeta.members.map(member => member.id);
                await cache.addSet(cacheKey, members, 60)
            } else logger.debug(`Cached hit: Found ${members?.length} members of the conversation`)

            logger.info('conversation.service: getAllMembers ended')
            return members || [];
        }
    }

    return conversationService;
}

module.exports = { createConversationService }