const { result } = require('lodash');
const { cache } = require('../config/cache.config');
const { logger } = require('../utils/logger');

const createConversationRepository = container => {
    const { models, cache, logger, database } = container.resolveAll();
    const { masterModels, replicaModels } = models;

    return {
        async createMessage(userId, data) {

            const { getDatabase } = database;

            const { Message, MessageAttachment, MessageRead, Threads, MessageAssociation } = masterModels;
            const { ConversationParticipant } = replicaModels
            if (!Message || !MessageAttachment) throw new Error("Models not found");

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
                return result;

            } catch (error) {

                await t.rollback();
                throw error;

            }

        },

        async updateMessage(userId, messageId, data, explicitOptions = {}) {
            const { conversationId, ...other } = data;

            const { Message } = masterModels;
            if (!Message) throw new Error("Model not found");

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
            return message;

        },

        async clearDraftAndCreate(userId, data) {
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
                return { success: true, message: 'Messages marked as read' };


            } catch (error) {
                await t.rollback();
                throw error;
            }
        },

        async createDraft(data) {

            const { getDatabase } = database;

            const { Message, MessageAttachment, Drafts } = masterModels;
            if (!Message || !MessageAttachment) throw new Error("Models not found");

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
                return { ...result.toJSON(), id: draft.id, messageId: result.id };

            } catch (error) {
                await t.rollback();
                if (error.name === "SequelizeUniqueConstraintError") throw new Error("This user is already a draft in this conversation.");
                throw error;
            }

        },

        async updateDraft(data) {

            // const { getDatabase } = database;
            const { getDatabase } = require('../config/database.config');

            const { userId, conversationId } = data;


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
                const result = draft ? await Message.update({ ...data }, {
                    where: {
                        senderId: userId,
                        sentAt: null
                    }
                })
                    : await Drafts.create({ userId, message: { ...data, senderId: userId, sentAt: null }, conversationId }, {
                        transaction: t,
                        include: ['message']
                    });

                await t.commit();
                return result[0] === 1 ? data : result;

            } catch (error) {
                await t.rollback();
                throw error;
            }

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
                                    [Op.lt]: new Date(Date.now() - 30 * 60 * 1000) // Delete if older than 30 minutes
                                }
                            }
                        ]
                    },
                    individualHooks: true,
                    transaction: t
                });
                await t.commit();
                return result;
            } catch (error) {
                await t.rollback();
                throw error;
            }

        },

        async findMessages(model, options) {
            const { Drafts, Saved, Threads, Message } = replicaModels;

            const types = {
                'drafts': Drafts,
                'saved': Saved,
                'threads': Threads,
                'message': Message,
            }
            return await types[model].findAndCountAll(options)

        },

        async findConversations(userId, filter) {
            const { conversationId, type, limit = 10, offset = 0, sortedBy } = filter;
            const { buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { formatResults } = require('../helpers/formatter.helper');
            const { ConversationParticipant, Conversation } = replicaModels;
            // const where = {}
            const { Op } = require('sequelize');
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

            // if (!user) throw new Error('Failed to find the user');
            // const result = { ...user?.conversations;
            const total = limit ? Math.ceil(count / limit) : 1;
            const page = limit ? Math.floor(offset / limit) + 1 : 1;
            console.log('working with ', limit, total, page)


            return { conversations: await formatResults(rows, { type: 'conversation-formatter' })({ userId, ConversationParticipant, Op }), total, page }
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
            else logger.logger.info('Cache hit for toggle for conversation ' + conversationId)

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

            if (!type || !title || ((!members || members.length <= 0) && type !== 'ideation')) throw new Error('type, title, and member details required');

            const t = await sequelize.transaction();
            try {
                const aiUser = { id: process.env.AI_USER_ID }
                const conversation = await Conversation.create({
                    type, title, public, description, createdBy: userId, organizationId, lastMessageAt: Date.now(), members: [...members, aiUser, { id: userId }].map(member => (member.id === userId ? { userId, role: 'admin' } : { userId: member.id }))
                }, {
                    include: ['members'],
                    transaction: t
                })

                if (!conversation) throw new Error('Failed to create the conversation');
                await t.commit();
                return conversation;
            } catch (error) {
                await t.rollback();
                throw error;
            }
        },

        async updateConversation(userId, data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const { Conversation } = masterModels;

            const { title, description, conversationId } = data;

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

                return await Conversation.findByPk(conversationId);
            } catch (error) {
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

            await cache.cache.delete(`${conversationId}:toggle`)

            return updatedConversation.toggle;
        },

        async addMembers(data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');
            const { Op } = require('sequelize');

            const { conversationId, members } = data;
            const { ConversationParticipant } = masterModels;

            const t = await sequelize.transaction();

            try {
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

                const deletedUserIds = removedParticipants.map(p => p.userId);

                if (deletedUserIds.length > 0) {
                    // await ConversationParticipant.restore({
                    //     where: {
                    //         conversationId,
                    //         userId: deletedUserIds
                    //     },
                    //     transaction: t
                    // });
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

                const newUsersToAdd = members
                    .filter(userId => !deletedUserIds.includes(userId)) // deleteUserIds removed!
                    .map(userId => ({
                        userId,
                        conversationId,
                    }));

                if (newUsersToAdd.length > 0) {
                    await ConversationParticipant.bulkCreate(newUsersToAdd, {
                        transaction: t
                    });
                }


                await t.commit();
                return { success: true, message: 'Members added successfully' };
            }
            catch (error) {
                await t.rollback();
                if (error.name === "SequelizeUniqueConstraintError") throw new Error("This user is already exist in this conversation!");
                throw error;
            }
        },

        async findMembers(filter) {

            const { limit = 10, offset = 0, userId } = filter;
            const { buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { formatResults } = require('../helpers/formatter.helper');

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

        async getEmojis() {
            const { Emoji } = replicaModels;
            return await Emoji.findAll()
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

            const { where, include, order } = await buildQueryConfig(userId, data, replicaModels, 'messageAttachments')
            const { limit = 10, offset = 0 } = data;

            try {

                const { count, rows: attachments } = await replicaModels.MessageAttachment.findAndCountAll({
                    attributes: ['id', 'storageUri', 'mediaCategory', 'mimeType', 'createdAt'],
                    include,
                    where,
                    order,
                    limit,
                    offset,
                    subQuery: false
                });

                const total = limit ? Math.ceil(count / limit) : 1;
                const page = limit ? Math.floor(offset / limit) + 1 : 1;

                return {
                    result: formatResults(attachments, { type: 'getMedia' })(),
                    total, page
                };
            } catch (error) {
                logger.logger.error('Database query failed:' + error);
                throw new Error('Failed to retrieve message attachments');
            }
        },

        async createNewAdmin(data) {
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
            return affectedCount;
        },

        async removeAdmin(data) {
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
            return affectedCount;
        },

        async removeMember(data) {
            const { ConversationParticipant } = masterModels;
            const { memberId, conversationId } = data;

            const affectedCount = await ConversationParticipant.destroy({
                where: {
                    userId: memberId,
                    conversationId
                },
                individualHooks: true
            })
            return affectedCount;
        },

        async leaveConversation(data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');

            const { ConversationParticipant, Conversation } = masterModels;
            const { memberId, conversationId, userId, isCreator } = data;

            const t = await sequelize.transaction();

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
                await t.commit();

                const affectedCount = memberId && isCreator
                    ? results[0][0] + results[1] // updateCount + destroyCount
                    : results[0]; // destroyCount

                return { affectedCount, memberId, isCreator };

            } catch (error) {
                await t.rollback();
                throw error;
            }
        },

        async deleteConversation(data) {
            const { getDatabase } = database;
            const sequelize = getDatabase('write');

            const { ConversationParticipant, Conversation } = masterModels;
            const { conversationId } = data;

            const t = await sequelize.transaction();

            try {
                const particpantCount = await ConversationParticipant.destroy({
                    where: {
                        conversationId
                    },
                    transaction: t,
                    individualHooks: true
                })
                const conversationCount = await Conversation.destroy({
                    where: {
                        id: conversationId
                    },
                    transaction: t
                });
                t.commit();

                return { affectedCount: particpantCount + conversationCount }
            } catch (error) {
                await t.rollback();
                throw error;
            }
        },

        async getConversationDetails(userId, data) {

            const { Conversation, MessageAttachment, Message } = replicaModels;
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

            return lastMessages;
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