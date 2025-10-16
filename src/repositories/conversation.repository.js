// const { cache } = require('../config/cache.config');
// const { logger } = require('../utils/logger');
const { groupBy, keyBy } = require('lodash');

const createConversationRepository = container => {
    const { models, cache, database } = container.resolveAll();
    const { masterModels, replicaModels } = models;
    const { logger } = container.resolve('logger');

    return {
        async createMessage(userId, data) {
            logger.info(`Repository: Creating message for user ${userId} in conversation ${data.conversationId}`);

            const { getDatabase, transaction } = require('../config/database.config');

            const { Message, MessageAttachment, MessageRead, Threads, MessageAssociation } = masterModels;
            const { ConversationParticipant } = replicaModels
            if (!Message || !MessageAttachment) {
                logger.error('Repository: Required models not found for message creation');
                throw new Error("Models not found");
            }

            const { attachments, conversationId, ...other } = data;

            const sequelize = getDatabase('read');
            const t = await sequelize.transaction();

            let messageRead;
            let result;

            const actions = {
                'pass': () => { },
                'createWithAttachments': async () => await Message.create({ ...other, conversationId, sendAt: Date.now(), attachments }, { include: ['attachments'], transaction: t }),
                'createWithoutAttchments': async () => await Message.create(data),
                'createMessageRead': async () => {
                    const participants = await ConversationParticipant.findAll({ where: { conversationId } }); // createMessageRead

                    messageRead = participants.map(mem => ({
                        messageId: result.id,
                        userId: mem.userId,
                        ...(mem.userId === userId && { readAt: Date.now() })
                    }));

                    await MessageRead.bulkCreate(messageRead, { transaction: t })
                },
                'createThreads': async () => await Threads.create({ userId: data.senderId, messageId: result.id, conversationId }, { transaction: t }),
                'createAssociation': async (messageId) => {
                    await MessageAssociation.bulkCreate(data.associations.map(member => ({ userId: member.id, associationType: 'mention', messageId })), { transaction: t })
                }
            }

            try {

                result = await actions[attachments && attachments.length > 0 ? 'createWithAttachments' : 'createWithoutAttchments']()
                await actions['createMessageRead']();
                await actions[data.parentMessageId ? 'createThreads' : 'pass']()
                await actions[data.associations && data.associations.length > 0 ? 'createAssociation' : 'pass'](result.id)
                await t.commit();
                logger.info(`Repository: Successfully created message ${result.id} with ${messageRead ? messageRead.length : 0} read receipts`);
                return result;

            } catch (error) {
                logger.error(`Repository: Failed to create message - ${error.message}`);
                await t.rollback();
                throw error;

            }

        },

        async updateMessage(userId, messageId, data, explicitOptions = {}) {
            const { conversationId, ...other } = data;
            logger.info(`Repository: Updating message ${messageId} for user ${userId} in conversation ${conversationId}`);

            const { Message } = masterModels;
            if (!Message) {
                logger.error('Repository: Message model not found');
                throw new Error("Model not found");
            }

            const result = await Message.update({ ...other, sentAt: Date.now() }, {
                where: {
                    id: messageId,
                    senderId: userId,
                    conversationId,
                },
                returning: true,
                ...explicitOptions

            });

            const message = result[1]?.[0]
            if (message) {
                logger.info(`Repository: Successfully updated message ${messageId}`);
            } else {
                logger.info(`Repository: No changes made to message ${messageId}`);
            }
            return message;

        },

        async clearDraftAndCreate(userId, data) {
            // Name may misguide but this is deleting draft and also deleting the message
            const { conversationId, } = data;
            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const t = await sequelize.transaction();

            try {
                const { messageId, ...other } = data;

                await masterModels.Drafts.destroy({
                    where: {
                        userId, conversationId
                    }
                }, { transaction: t })

                await this.deleteMessage({ messageId, userId })

                await t.commit();
            } catch (error) {
                await t.rollback();
                throw error;
            }
        },

        async markRead(userId, messages) {
            const { getDatabase } = database;
            logger.info(`Repository: Marking ${messages.length} messages as read for user ${userId}`);

            const { MessageRead } = masterModels;

            const sequelize = getDatabase('read');
            const t = await sequelize.transaction();

            const messageIds = messages.map(message => message.id);

            try {
                await MessageRead.update({
                    readAt: Date.now(),
                },
                    {
                        where: {
                            userId,
                            messageId: messageIds
                        },
                        transaction: t
                    }
                );

                await t.commit();
                logger.info(`Repository: Successfully marked ${messages.length} messages as read for user ${userId}`);
                return { success: true, message: 'Messages marked as read' };

            } catch (error) {
                logger.error(`Repository: Failed to mark messages as read - ${error.message}`);
                await t.rollback();
                throw error;
            }
        },

        async createDraft(data) {
            logger.info(`Repository: Creating draft for user ${data.userId} in conversation ${data.conversationId}`);

            const { getDatabase } = database;

            const { Message, MessageAttachment, Drafts } = masterModels;
            if (!Message || !MessageAttachment) {
                logger.error('Repository: Required models not found for draft creation');
                throw new Error("Models not found");
            }

            const sequelize = getDatabase('read');
            const t = await sequelize.transaction();
            try {

                const { attachments, ...other } = data
                let result;

                if (attachments && attachments.length > 0) {
                    result = await Message.create({ ...other, sentAt: null, attachments }, { include: ['attachments'] }, { transaction: t });
                }
                else result = await Message.create({ ...data, sentAt: null }, { transaction: t });

                const draft = await Drafts.create({ userId: data.userId, messageId: result.id, conversationId: data.conversationId }, { transaction: t })

                await t.commit();
                logger.info(`Repository: Successfully created draft with ID ${draft.id} and message ID ${result.id}`);
                return { ...result.toJSON(), id: draft.id, messageId: result.id };

            } catch (error) {
                logger.error(`Repository: Failed to create draft - ${error.message}`);
                await t.rollback();
                if (error.name === "SequelizeUniqueConstraintError") throw new Error("This user is already a draft in this conversation.");
                throw error;
            }

        },

        async createPinMessage(data) {

            logger.info('Repository: CreatePinMessage function started')
            const { messageId, conversationId, pinnedBy } = data
            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const t = await sequelize.transaction();

            try {

                logger.debug('starting transaction for changing the message pin state and creating new pin message')

                const messageToReturn = await masterModels.PinMessage.create({ messageId, conversationId, pinnedBy }, { transaction: t })
                const data = await masterModels.Message.update({ pinned: true }, { where: { id: messageId }, transaction: t })
                if (data?.[0] <= 0) {
                    const errorMessage = 'Failed to find the message for updating the pinned status';
                    logger.error(errorMessage)
                    throw new Error(errorMessage)
                }

                logger.debug('Clearing cache for pin messages')
                await cache.cache.delete(`conversation:${conversationId}:pinMessages`)

                await t.commit();

                logger.info('Repository: CreatePinMessage function ended')
                return messageToReturn;

            }
            catch (error) {
                await t.rollback();
                logger.error('Failed to create the pin message', error.name)
                if (error.name === 'SequelizeUniqueConstraintError') {
                    throw new Error('Message is already pinned in this conversation');
                }
                throw error
            }

        },

        async getPinMessages(filter) {
            logger.info('Repository: GetPinMessage function started')
            const { conversationId, messageId } = filter;
            const pinMessage = replicaModels.PinMessage;

            logger.debug(`Constructing where param with message id ${messageId} and ${conversationId}`)
            const whereParam = {};
            Object.entries({ conversationId, messageId }).forEach(([key, value]) => {
                if (value) whereParam[key] = value;
            })

            // storing/checking on all the messages of the conversation not only one pin message
            const cacheKey = `conversation:${conversationId}:pinMessages`;
            const cachedPinMessages = await cache.cache.get(cacheKey);
            if (!whereParam.messageId && whereParam.conversationId && cachedPinMessages) {
                logger.debug('Cache hit for pin messages')
                return cachedPinMessages;
            }

            const result = await pinMessage.findAll({ where: whereParam })

            if (!whereParam.messageId && whereParam.conversationId) {
                logger.debug('Saving in the cache')
                await cache.cache.set(cacheKey, result, 60)
            }

            logger.info('Repository: GetPinMessage function ended found ' + result.length + ' records')
            return result;
        },

        async unPinMessage(data) {

            logger.info('Repository: unPinMessage function started')
            const { messageId, conversationId } = data;
            if (!messageId || !conversationId) {
                const errorMessage = 'messageId and conversationId are required to unpin a message';
                logger.error(errorMessage);
                throw new Error(errorMessage);
            }

            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const t = data.transaction || await sequelize.transaction();
            try {
                const result = await masterModels.PinMessage.destroy({ where: { messageId, conversationId } }, { transaction: t })
                const updatedMessages = await masterModels.Message.update({ pinned: false }, { where: { id: messageId }, transaction: t })
                if (updatedMessages[0] <= 0) throw new Error('No message updated for pinned status false')
                if (!data.transaction) await t.commit();

                const cacheKey = `conversation:${conversationId}:pinMessages`
                await cache.cache.delete(cacheKey);

                logger.info('Repository: unPinMessage function ended')
                return result;
            } catch (error) {
                if (!data.transaction) await t.rollback();
                logger.error(error)
                throw error;
            }

        },

        async updateDraft(data) {
            const { userId, conversationId } = data;
            logger.info(`Repository: Updating draft for user ${userId} in conversation ${conversationId}`);

            // const { getDatabase } = database;
            const { getDatabase } = require('../config/database.config');


            const { Message, Drafts } = masterModels;
            // const { Message, MessageAttachment, Drafts } = masterModels;


            const sequelize = getDatabase('read');
            const t = await sequelize.transaction();
            try {

                const { attachments, ...other } = data;
                const draft = await Drafts.findOne({
                    where: {
                        userId,
                        conversationId
                    }
                });

                // const [message] = await Message.upsert({
                //     senderId: data.userId,
                //     ...data,
                //     sentAt: null
                // }, {
                //     where: {
                //         senderId: data.userId,
                //         conversationId: data.conversationId,
                //         sentAt: null
                //     },
                //     transaction: t,
                // });
                logger.debug(draft ? 'Found draft against the user' : 'Creating new draft, no draft found against user conversation')

                const result = draft ? await Message.update({ ...data }, {
                    where: {
                        senderId: userId,
                        conversationId,
                        sentAt: null
                    },
                    transaction: t
                })
                    : await Drafts.create({ userId, message: { ...data, senderId: userId, sentAt: null }, conversationId }, {
                        transaction: t,
                        include: ['message']
                    });

                await t.commit();
                logger.info(`Repository: Successfully ${result[0] === 1 ? 'updated existing' : 'created new'} draft for user ${userId}`);
                return result[0] === 1 ? data : result;

            } catch (error) {
                logger.error(`Repository: Failed to update draft - ${error.message}`);
                await t.rollback();
                throw error;
            }

        },

        async deleteDraft(data) {
            logger.info('conversation.repository: deleteDraft started')
            // const { getDatabase } = database;
            const { getDatabase } = require('../config/database.config');
            const { Op, where } = require('sequelize')

            const { userId, conversationId } = data;
            logger.debug(`Request for deletion of ${conversationId ? `${conversationId.length}` : ` all `} drafts`)

            const { Message, Drafts } = masterModels;
            // const { Message, MessageAttachment, Drafts } = masterModels;

            let t;
            const sequelize = getDatabase('write');
            if (data.transaction) {
                logger.debug('Using existing transaction for deleteDraft operation')
                t = data.transaction;
            }
            else {
                logger.debug('Creating new transaction for deleteDraft operation')
                t = await sequelize.transaction();
            }
            try {
                const draftCount = await Drafts.destroy({
                    where: {
                        userId,
                        conversationId: conversationId?.length >= 0 ? { [Op.in]: conversationId } : { [Op.not]: null }
                    },
                    transaction: t,
                    force: true
                });

                logger.debug('destroying messages ')
                const where = {
                    senderId: userId,
                    sentAt: null
                }

                if (conversationId)
                    where.conversationId = {
                        [Op.in]: conversationId,
                    }

                const messageCount = await Message.destroy({
                    where,
                    transaction: t,
                    force: true
                });

                if (!data.transaction) {
                    logger.debug('Committing the transaction for deleteDraft operation')
                    await t.commit()
                }
                else logger.debug('Not committing the transaction as it is passed from outside for deleteDraft operation')

                logger.info('conversation.repository: deleteDraft ended')
                return { messageCount, draftCount };

            } catch (error) {
                if (!data.transaction) await t.rollback();
                throw error;
            }

        },

        async deleteSavedConversation(data) {
            logger.info('Repository: deleteSavedConversation started')
            const { conversationId, userId, transaction } = data;
            const { Saved } = masterModels;
            const options = {};
            if (transaction) {
                options.transaction = transaction;
            }
            const deletedSaved = await Saved.destroy({ where: { conversationId, userId } }, options)
            logger.info('Repository: deleteSavedConversation ended')
            return deletedSaved
        },

        async createSaved(data) {
            try {
                const { messageId, userId } = data;

                const message = await replicaModels.Message.findByPk(messageId);
                if (!message) throw new Error('Message not found');

                const conversationId = message.conversationId;
                return await masterModels.Saved.create({ messageId, userId, status: 'In Progress', conversationId });

            } catch (error) {
                if (error.name === "SequelizeUniqueConstraintError") throw new Error("This user is already saved this message!");
                throw error;
            }

        },

        async updateSaved(data) {
            const { status, messageId } = data;
            const { Saved } = masterModels;

            return await Saved.update({ status }, {
                where: { messageId }
            });


        },

        async deleteSaved(data) {
            const { messageId, userId } = data;
            const { Saved } = masterModels;

            const result = await Saved.destroy({
                where: {
                    messageId: messageId,
                    userId: userId
                }
            });
            return result;

        },

        async deleteMessage(data) {
            const { messageId, userId } = data;
            logger.info(`Repository: Attempting to delete message ${messageId} for user ${userId}`);

            const { Message } = masterModels;
            const { Op } = require('sequelize');

            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const t = await sequelize.transaction();

            try {
                const result = await Message.destroy({
                    where: {
                        id: messageId,
                        senderId: userId,
                        [Op.or]: [
                            { sentAt: null }, // Delete if sentAt is null
                            {
                                sentAt: {
                                    [Op.gte]: new Date(Date.now() - 30 * 60 * 1000) // Delete if younger than 30 minutes
                                }
                            }
                        ]
                    },
                    individualHooks: true,
                    returning: true,
                    transaction: t
                });
                await t.commit();
                logger.info(`Repository: Message ${messageId} ${result?.[0] ? 'successfully deleted' : 'not found or not eligible for deletion'}`);
                return result?.[0];
            } catch (error) {
                logger.error(`Repository: Failed to delete message ${messageId} - ${error.message}`);
                await t.rollback();
                throw error;
            }

        },

        async findMessages(model, options) {
            const { userId, ...other } = options;
            const { Drafts, Saved, Threads, Message } = replicaModels;
            logger.info(`Repository: Finding messages for model ${model} with limit ${options.limit}, offset ${options.offset}`);

            const types = {
                'drafts': Drafts,
                'saved': Saved,
                'threads': Threads,
                'message': Message,
            }
            logger.debug('Querying the messages')
            const result = await types[model].findAndCountAll(other);
            logger.debug(`Found ${result.count} messages`)

            // {
            //     model: models.Message, as: 'parentMessage', include: [
            //         { model: models.User, as: 'sender', attributes: ['id', 'displayName', 'avatarUrl', 'bio'] },
            //         { model: models.MessageAttachment, as: 'attachments', attributes: ['storageUri', 'mediaCategory', 'mimeType'] },
            //         { model: models.MessageRead, attributes: [], where: { userId }, required: true }
            //     ],
            //         required: false, subQuery: false
            // },
            // {
            //     model: models.MessageAssociation, as: 'reaction', attributes: ['userId', 'associationType', 'emoji'], required: false,
            //         include: [
            //             { model: models.Emoji, as: 'emojiDetails' },
            //             { model: models.User, as: 'reactedUser', attributes: ['displayName', 'avatarUrl'] }
            //         ]
            // },
            if (model === 'message') {

                logger.warn('Base message is queried, parent messages and reactions are not included')

                const parentMessageIds = []
                const messageIds = []

                result.rows.forEach(message => {
                    parentMessageIds.push(message.parentMessageId);
                    messageIds.push(message.id);
                })
                logger.debug('Finding the parent messages separately')
                const parentMessageData = await replicaModels.Message.findAll({
                    where: { id: parentMessageIds }, include: [
                        { model: replicaModels.User, as: 'sender', attributes: ['id', 'displayName', 'avatarUrl', 'bio'] },
                        { model: replicaModels.MessageAttachment, as: 'attachments', attributes: ['storageUri', 'mediaCategory', 'mimeType'] },
                        { model: replicaModels.MessageRead, attributes: [], where: { userId }, required: true }
                    ],
                })
                logger.debug('Finding the reaction separately')
                const reactionData = await replicaModels.MessageAssociation.findAll({
                    where: { messageId: messageIds }, attributes: ['userId', 'associationType', 'emoji', 'messageId'], required: false,
                    include: [
                        { model: replicaModels.Emoji, as: 'emojiDetails' },
                        { model: replicaModels.User, as: 'reactedUser', attributes: ['displayName', 'avatarUrl'] }
                    ]
                })

                logger.debug('Finding the saved message')
                const savedMeta = await replicaModels.Saved.findAll({ where: { userId }, attributes: ['messageId', 'status'] })
                const savedMessages = keyBy(savedMeta, 'messageId')

                logger.debug(`Found ${parentMessageData.length} parent messages and ${reactionData.length} reactions`)
                // const parentMessage = groupBy(parentMessageData, 'messageId')
                logger.debug('Grouping parent message and reactions with lodash')
                const parentMessage = keyBy(parentMessageData, 'id')
                const reaction = groupBy(reactionData, 'messageId')
                logger.info(`Repository: Found ${result.count} ${model} messages`);
                return { ...result, parentMessage, reaction, savedMessages };

            }
            logger.info(`Repository: Found ${result.count} ${model} messages`);
            return result;

        },

        async findConversations(userId, filter) {
            const { conversationId, type, limit = 10, offset = 0, sortedBy } = filter;
            logger.info(`Repository: Finding conversations for user ${userId} with limit ${limit}, offset ${offset}`);
            const { buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { formatResults } = require('../helpers/formatter.helper');
            const { ConversationParticipant, Conversation, PinMessage, User, MessageRead, Message } = replicaModels;
            const { Op } = require('sequelize');
            logger.info(`Repository: Building query config for conversations${conversationId ? ` with conversationId ${conversationId}` : ''}`);
            const { where, include, order } = await buildQueryConfig(userId, { ...filter, id: conversationId }, replicaModels, 'conversations')

            const { rows, count } = await Conversation.findAndCountAll({
                where,
                include,
                order,
                // include: [{
                //   model: ConversationParticipant,
                //   as: 'members',
                //   where: {
                //     userId: {
                //       [Op.ne]: userId // exclude the current user
                //     }
                //   },
                //   include: [{
                //     model: User,
                //     as: 'member' // alias used in association
                //   }]
                // }],
                limit, offset
            }
            );

            const conversations = conversationId || rows.map(c => c.id)
            logger.debug('Fetching the pin messages for ' + (Array.isArray(conversations) ? conversations.length : conversationId))
            // const pinMessages = await this.getPinMessages({ conversationId: conversations })
            const pinMessages = await PinMessage.findAll({
                where: { conversationId: conversations }, include: [
                    { model: Message, as: 'message', required: true, include: [{ model: MessageRead, attributes: [], required: true, where: { userId } }] },
                    { model: User, as: 'pinner', attributes: ['displayName', 'avatarUrl', 'id'] }
                ]
            })
            logger.debug(`Found ${pinMessages.length} pinned messages, grouping them`)
            const pinMessagesGroupedByConversation = groupBy(pinMessages, 'conversationId')

            // if (!user) throw new Error('Failed to find the user');
            // const result = { ...user?.conversations;
            const total = limit ? Math.ceil(count / limit) : 1;
            const page = limit ? Math.floor(offset / limit) + 1 : 1;

            logger.info(`Repository: Found ${count} conversations, page ${page} of ${total}`);
            return { conversations: await formatResults({ rows, pinMessages: pinMessagesGroupedByConversation }, { type: 'conversation-formatter' })({ userId, ConversationParticipant, Op }), total, page }
        },


        async findToggle(filter) {
            const { conversationId } = filter;
            const { Conversation } = replicaModels;
            let toggleState = await cache.cache.get(`${conversationId}:toggle`)

            if (toggleState?.toggle === null || toggleState?.toggle === undefined) {
                const conversationData = await Conversation.findByPk(conversationId);
                toggleState = { toggle: conversationData.toggle };
                await cache.cache.set(`${conversationId}:toggle`, toggleState)
            }
            else logger.info('Cache hit for toggle for conversation ' + conversationId)

            return { ...toggleState };
        },

        async countUnreadMessages(userId, data) {
            const { Sequelize } = require("sequelize");
            const { Conversation, Message, MessageRead } = replicaModels;

            if (!data.conversations || data.conversations.length <= 0) return []

            const result = await Conversation.findAll({
                where: { id: data.conversations },
                attributes: [
                    ["id", 'conversationId'],
                    [
                        Sequelize.fn("COUNT", Sequelize.col("messages.id")),
                        "unreadCount"
                    ]
                ],
                include: [
                    {
                        model: Message,
                        as: "messages",
                        attributes: [],
                        required: false,
                        include: [
                            {
                                model: MessageRead,
                                attributes: [],
                                required: true,
                                where: { readAt: null, userId }
                            }
                        ]
                    }
                ],
                group: ["conversation.id"]
            });

            return result;
        },

        async countUnreadOfAllUsers({ conversationId }) {

            const { MessageRead, Message } = replicaModels;

            const { fn, col } = require("sequelize");

            const unreadCounts = await Message.findAll({
                attributes: [
                    [col("MessageReads.userId"), "userId"],
                    [fn("COUNT", col("MessageReads.userId")), "unreadCount"]
                ],
                include: [
                    {
                        model: MessageRead,
                        as: 'MessageReads',
                        attributes: [],
                        where: { readAt: null }, // unread only
                        required: true
                    }
                ],
                where: {
                    conversationId: conversationId // <- pass your conversationId here
                },
                raw: true,
                group: ["MessageReads.userId"]
            });

            return unreadCounts;


        },

        async createConversation(userId, data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');

            const { Conversation } = masterModels;
            const { type, title, public = false, members = [], organizationId, description } = data;

            logger.info(`Repository: Creating ${type} conversation "${title}" with ${members.length} members`);

            if (!type || !title || ((!members || members.length <= 0) && type !== 'ideation')) throw new Error('type, title, and member details required');

            const t = await sequelize.transaction();
            try {
                // Using only the members passed from the mediator (which already handles the union set)
                const conversation = await Conversation.create({
                    type, title, public, description, createdBy: userId, organizationId, lastMessageAt: Date.now(), members: members.map(member => (member.id === userId ? { userId, role: 'admin' } : { userId: member.id }))
                }, {
                    include: ['members'],
                    transaction: t
                })

                if (!conversation) {
                    logger.error('Repository: Failed to create conversation - database operation returned null');
                    throw new Error('Failed to create the conversation');
                }
                await t.commit();
                logger.info(`Repository: Successfully created conversation ${conversation.id}`);
                return conversation;
            } catch (error) {
                logger.error(`Repository: Failed to create conversation - ${error.message}`);
                await t.rollback();
                throw error;
            }
        },

        async updateConversation(userId, data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const { Conversation } = masterModels;

            const { title, description, conversationId } = data;
            logger.info(`Repository: Updating conversation ${conversationId} for user ${userId}${title ? ' with new title' : ''}${description ? ' with new description' : ''}`);

            if (!title && !description) throw new Error('title or description required');

            const t = await sequelize.transaction();
            try {
                const conversation = await Conversation.findOne({
                    where: { id: conversationId },
                    transaction: t
                });

                if (!conversation) throw new Error('Conversation not found');
                if (!conversation.createdBy === userId) throw new Error('Only admin can update conversation');

                const updateFields = {};

                if (title) updateFields.title = title;
                if (description) updateFields.description = description;

                const result = await Conversation.update(updateFields, {
                    where: { id: conversationId },
                    transaction: t
                });

                if (result.affectedRows === 0) throw new Error('Failed to update conversation');

                await t.commit();
                logger.info(`Repository: Successfully updated conversation ${conversationId}`);
                return await Conversation.findByPk(conversationId);
            } catch (error) {
                logger.error(`Repository: Failed to update conversation ${conversationId} - ${error.message}`);
                await t.rollback();
                throw error;
            }
        },

        // AI toggle in chat
        async toggle(data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');

            const { Conversation } = masterModels;
            const { conversationId } = data;

            logger.info(`Repository: Toggling AI state for conversation ${conversationId}`);

            const [affectedCount, [updatedConversation]] = await Conversation.update(
                {
                    toggle: sequelize.literal('NOT toggle')
                },
                {
                    where: { id: conversationId },
                    returning: true //return updated record
                }
            );

            if (affectedCount === 0) {
                throw new Error('Conversation not found');
            }

            await cache.cache.delete(`${conversationId}:toggle`);

            logger.info(`Repository: Successfully toggled AI state to ${updatedConversation.toggle} for conversation ${conversationId}`);
            return updatedConversation.toggle;
        },

        async addMembers(data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const { Op } = require('sequelize');

            const { conversationId, members } = data;
            logger.info(`Repository: Adding ${members.length} members to conversation ${conversationId}`);
            const { ConversationParticipant } = masterModels;

            const t = await sequelize.transaction();

            try {
                logger.debug('Finding the participants that were removed (deletedAt is not null)')
                const removedParticipants = await ConversationParticipant.findAll({
                    where: {
                        conversationId,
                        userId: members,
                        deletedAt: {
                            [Op.ne]: null
                        }
                    },
                    paranoid: false,
                    raw: true,
                    transaction: t,
                });

                logger.debug(`Found ${removedParticipants.length} removed participants to restore`);
                const deletedUserIds = removedParticipants.map(p => p.userId);

                if (deletedUserIds.length > 0) {
                    // await ConversationParticipant.restore({
                    //     where: {
                    //         conversationId,
                    //         userId: deletedUserIds
                    //     },
                    //     transaction: t
                    // });
                    logger.debug('updating the role of conversation participants')
                    await ConversationParticipant.update(
                        { deletedAt: null, joinedAt: new Date(), leftAt: null },
                        {
                            where: {
                                conversationId,
                                userId: deletedUserIds
                            },
                            paranoid: false,
                            transaction: t
                        }
                    );
                }

                logger.debug('Finding the remaining users to add')
                const newUsersToAdd = members
                    .filter(userId => !deletedUserIds.includes(userId)) // deleteUserIds removed!
                    .map(userId => ({
                        userId,
                        conversationId,
                    }));

                if (newUsersToAdd.length > 0) {
                    logger.debug(`Found ${newUsersToAdd.length} remaining users, adding them`)
                    await ConversationParticipant.bulkCreate(newUsersToAdd, {
                        transaction: t
                    });
                }


                await t.commit();

                logger.debug('Deleting the cache');
                await cache.cache.delete(`conversation:${conversationId}:allMembers`);

                logger.info(`Repository: Successfully added members to conversation ${conversationId}`);
                return { success: true, message: 'Members added successfully' };
            }
            catch (error) {
                logger.error(`Repository: Failed to add members to conversation ${conversationId} - ${error.message}`);
                await t.rollback();
                if (error.name === "SequelizeUniqueConstraintError") throw new Error("This user is already exist in this conversation!");
                throw error;
            }
        },

        async findMembers(filter) {
            const { limit = 10, offset = 0, userId } = filter;
            logger.info(`Repository: Finding members with limit ${limit}, offset ${offset}`);
            const { buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { formatResults } = require('../helpers/formatter.helper');

            logger.info(`Repository: Building query config for members search`);
            const { where, include, order } = await buildQueryConfig(userId, filter, replicaModels, 'members')
            const { rows, count } = await replicaModels.User.findAndCountAll({
                include,
                where,
                limit,
                offset,
                order
            });

            if (!rows) throw new Error('Failed to find the members');

            const total = limit ? Math.ceil(count / limit) : 1;
            const page = limit ? Math.floor(offset / limit) + 1 : 1;

            logger.info(`Repository: Found ${count} members, page ${page} of ${total}`);
            return { members: formatResults(rows, { type: 'members' })(), total, page };
        },

        async checkExistingDM(currentUserId, memberId) {

            const { Op } = require('sequelize');
            const { Conversation, ConversationParticipant } = replicaModels;

            const existingDm = await Conversation.findOne({
                where: {
                    type: 'dm',
                },
                include: [
                    {
                        model: ConversationParticipant,
                        as: 'members',
                        where: {
                            userId: {
                                [Op.in]: [currentUserId, memberId],
                            },
                        },
                        attributes: ['userId'],
                    },
                ],
                // group: ['conversation.id'],
                // having: Sequelize.literal(`COUNT(DISTINCT "members"."userId") = 2`)
            });
            return existingDm;
        },
        async createEmoji(data) {
            const { Emoji } = masterModels;
            return await Emoji.create(data)
        },

        async getEmojis(data = {}) {
            logger.info('Repository: getEmojis started');
            const { Emoji } = replicaModels;
            const { id } = data;

            let result = null;

            if (id) {
                result = await Emoji.findOne({ where: { id } });
            }
            else result = await Emoji.findAll();
            logger.info('Repository: getEmojis ended');
            return result;
        },

        async createAssociation(data) {
            const { MessageAssociation } = masterModels;
            try {
                return await MessageAssociation.create(data)
            } catch (error) {
                if (error.name === 'SequelizeUniqueConstraintError') throw new Error('A user can only react on one given message')
            }
        },

        async getMedia(userId, data) {
            const { buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { formatResults } = require('../helpers/formatter.helper');
            const { limit = 10, offset = 0 } = data;

            logger.info(`Repository: Getting media for user ${userId} with limit ${limit}, offset ${offset}`);
            const { where, include, order } = await buildQueryConfig(userId, data, replicaModels, 'messageAttachments')

            try {

                const { count, rows: attachments } = await replicaModels.MessageAttachment.findAndCountAll({
                    attributes: ['id', 'name', 'storageUri', 'mediaCategory', 'mimeType', 'createdAt'],
                    include,
                    where,
                    order,
                    limit,
                    offset,
                    subQuery: false
                });

                const total = limit ? Math.ceil(count / limit) : 1;
                const page = limit ? Math.floor(offset / limit) + 1 : 1;

                logger.info(`Repository: Found ${count} media attachments, page ${page} of ${total}`);
                return {
                    result: formatResults(attachments, { type: 'getMedia' })(),
                    total, page
                };
            } catch (error) {
                logger.error(`Repository: Failed to retrieve media attachments - ${error.message}`);
                throw new Error('Failed to retrieve message attachments');
            }
        },

        async createNewAdmin(data) {
            logger.info(`Repository: Creating new admin in conversation ${data.conversationId}`);
            const { ConversationParticipant } = masterModels;
            const { conversationId, newAdminId } = data;

            const [affectedCount, [updatedAdmin]] = await ConversationParticipant.update(
                {
                    role: 'admin'
                },
                {
                    where: { conversationId, userId: newAdminId },
                    returning: true //return updated record
                }
            );
            logger.info(`Repository: Successfully updated user ${newAdminId} to admin in conversation ${conversationId}`);
            return affectedCount;
        },

        async removeAdmin(data) {
            logger.info(`Repository: Removing admin role from user ${data.adminId} in conversation ${data.conversationId}`);
            const { ConversationParticipant } = masterModels;
            const { conversationId, adminId } = data;

            const [affectedCount, [updatedAdmin]] = await ConversationParticipant.update(
                {
                    role: 'member'
                },
                {
                    where: { conversationId, userId: adminId },
                    returning: true //return updated record
                }
            );
            logger.info(`Repository: Successfully removed admin role from user ${adminId} in conversation ${conversationId}`);
            return affectedCount;
        },

        async removeMember(data) {
            const { ConversationParticipant } = masterModels;
            const { memberId, conversationId } = data;

            logger.info(`Repository: Removing member ${memberId} from conversation ${conversationId}`);

            const affectedCount = await ConversationParticipant.destroy({
                where: {
                    userId: memberId,
                    conversationId
                },
                individualHooks: true
            });
            logger.info(`Repository: ${affectedCount > 0 ? 'Successfully removed' : 'Failed to remove'} member ${memberId} from conversation ${conversationId}`);
            if (affectedCount > 0) {
                logger.debug('Removing member from the cache');
                await cache.cache.delete(`conversation:${conversationId}:allMembers`);
            }
            return affectedCount;
        },

        async leaveConversation(data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');

            const { ConversationParticipant, Conversation } = masterModels;
            const { memberId, conversationId, userId, isCreator } = data;

            logger.info(`Repository: User ${userId} ${isCreator ? '(creator)' : ''} leaving conversation ${conversationId}${memberId ? ` with new admin ${memberId}` : ''}`);

            const t = data.transaction || await sequelize.transaction();

            try {
                const actions = memberId && isCreator ? [
                    ConversationParticipant.update(
                        { role: 'admin' },
                        { where: { userId: memberId, conversationId }, transaction: t }
                    ),
                    ConversationParticipant.destroy(
                        { where: { userId, conversationId }, transaction: t, individualHooks: true }
                    ),
                    Conversation.update(
                        { createdBy: memberId },
                        { where: { id: conversationId }, transaction: t }
                    )
                ] : [
                    ConversationParticipant.destroy(
                        { where: { userId, conversationId }, transaction: t, individualHooks: true }
                    )
                ];

                const results = await Promise.all(actions);



                if (!data.transaction) await t.commit();

                const affectedCount = memberId && isCreator
                    ? results[0][0] + results[1] // updateCount + destroyCount
                    : results[0]; // destroyCount

                logger.info(`Repository: Successfully processed leave request. ${affectedCount} records affected`);
                return { affectedCount, memberId, isCreator };

            } catch (error) {
                logger.error(`Repository: Failed to process leave request - ${error.message}`);
                if (!data.transaction) await t.rollback();
                throw error;
            }
        },

        async deleteConversation(data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');

            const { ConversationParticipant, Conversation } = masterModels;
            const { conversationId } = data;

            logger.info(`Repository: Deleting conversation ${conversationId} and all its participants`);

            const t = data.transaction || await sequelize.transaction();

            try {
                logger.debug('Removing the conversation participants')
                const particpantCount = await ConversationParticipant.destroy({
                    where: {
                        conversationId
                    },
                    transaction: t,
                    individualHooks: true
                })
                logger.debug('Removed ' + particpantCount + ' participants')
                logger.debug('Deleting the conversation')
                const conversationCount = await Conversation.destroy({
                    where: {
                        id: conversationId
                    },
                    transaction: t
                });

                if (!data.transaction) await t.commit();

                logger.info(`Repository: Successfully deleted conversation ${conversationId}. Removed ${particpantCount} participants and ${conversationCount} conversation record`);
                return { affectedCount: particpantCount + conversationCount }
            } catch (error) {
                logger.error(`Repository: Failed to delete conversation ${conversationId} - ${error.message}`);
                if (!data.transaction) await t.rollback();
                throw error;
            }
        },

        async getConversationDetails(userId, data) {
            logger.info(`Repository: Fetching details for conversation ${data.conversationId} for user ${userId}`);
            const { Conversation, MessageAttachment, Message } = replicaModels;
            logger.info('Fetching conversation details from database');
            const result = await Conversation.findByPk(data.conversationId, {
                include: [
                    { model: replicaModels.User, as: 'creator', attributes: ['displayName', 'avatarUrl', 'id', 'email'] },
                    {
                        association: 'members',
                        attributes: ['role', 'joinedAt'],
                        include: ['members']
                    }
                ]
            })
            logger.info('Fetching attachments of the conversation');
            const attachments = await MessageAttachment.findAll({
                include: [
                    { model: Message, as: 'message', attributes: ['id', 'senderId', 'createdAt', 'sentAt'], where: { conversationId: data.conversationId }, }
                ],
                where: {
                    mediaCategory: ['image', 'video']
                }
            })

            return { result, attachments }
        },

        async findLastMessages({ conversations }) {
            logger.info(`Repository: Fetching last messages for conversations: ${conversations.join(', ')}`);
            if (!conversations || conversations.length <= 0) return []

            const sequelize = database.getDatabase('read');
            const lastMessages = await sequelize.query(`
                select id, "conversationId", "sentAt", content from message m , (
                    select MAX("sentAt") as "maxSentAt" from message where "sentAt" is not null group by "conversationId" having "conversationId" in (:conversations)
                )  t
                where m."sentAt" = t."maxSentAt" and m."sentAt" is not null
                `,
                {
                    replacements: { conversations },
                    type: sequelize.QueryTypes.SELECT,
                }
            )
            logger.debug(`Repository: Retrieved ${lastMessages.length} last messages`);

            logger.debug('Finding the attachments of the last messages');
            const attachments = await replicaModels.MessageAttachment.findAll({
                where: { messageId: lastMessages.map(m => m.id) },
                attributes: ['mediaCategory', 'messageId'],
                raw: true
            })

            const { groupBy } = require('lodash');
            logger.debug('Mapping ' + attachments?.length + ' attachments to their respective messages' + attachments?.length > 0 ? ' of type ' + attachments.mediaCategory : ' (no attachments found)');

            const attachmentMap = groupBy(attachments, 'messageId');
            const LastMessageMap = lastMessages.map(messageEle => ({ ...messageEle, attachments: attachmentMap[messageEle.id] }))

            logger.info('Repository: findLastMessages completed');

            return LastMessageMap || []
        },

        async findMessageMeta({ messageObject, relativeField }) {
            const { Op } = require('sequelize')
            const metaRelatedFields = ['createdAt', 'sentAt', 'deletedAt']

            if (!metaRelatedFields.includes(relativeField)) throw new Error("Failed to fetch the meta, invalid field")

            const result = await replicaModels.Message.count({ where: { conversationId: messageObject.conversationId, [relativeField]: { [Op.lte]: messageObject[relativeField] } }, order: [[relativeField, 'ASC']] })
            return result;
        },

        async getMessageMetaInBulk({ messages }) {

            const { getDatabase } = database;
            if (messages.length <= 0) return []

            const { ids, conversations } = messages.reduce((acc, obj) => {
                acc.ids.push(obj.id);
                acc.conversations.push(obj.conversationId);
                return acc;
            }, { ids: [], conversations: [] });
            const sequelize = getDatabase('read');

            const rows = await sequelize.query(`
                SELECT t.offset, t."conversationId", t.id from message m JOIN (
                SELECT ROW_NUMBER() OVER (PARTITION BY "conversationId" ORDER BY "sentAt") AS offset, id, "conversationId"
                FROM message
                WHERE "sentAt" is not null AND "conversationId" IN (:convId)
                ) t
                on m.id = t.id
                WHERE m.id IN (:msgId)
            `, {
                replacements: { msgId: ids, convId: conversations },
                type: sequelize.QueryTypes.SELECT
            });

            return rows;
        }
    }
}

module.exports = { createConversationRepository };