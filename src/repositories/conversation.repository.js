const { result } = require('lodash');
const { cache } = require('../config/cache.config');
const { logger } = require('../utils/logger');

const createConversationRepository = ({ models, cache, logger, database }) => {
    return {
        async createMessage(userId, data) {

            const { getDatabase, transaction } = require('../config/database.config');

            const { Message, MessageAttachment, ConversationParticipant, MessageRead, Threads, MessageAssociation } = models;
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

            const { Message } = models;
            if (!Message) throw new Error("Model not found");


            const result = await Message.update({ ...other, editedAt: Date.now() }, {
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

        async markRead(userId, messages) {
            const { getDatabase } = require('../config/database.config');

            const { MessageRead } = models;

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

            const { getDatabase } = require('../config/database.config');

            const { Message, MessageAttachment, Drafts } = models;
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
                if (error.name === "SequelizeUniqueConstraintError") throw new Error("This user is already a draft in this conversation.");
                await t.rollback();
                throw error;
            }

        },

        async updateDraft(data) {

            // const { getDatabase } = database;
            const { getDatabase } = require('../config/database.config');

            const { userId, conversationId } = data;


            const { Message, Drafts } = models;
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
                    },
                    transaction:t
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

        async deleteDraft(data) {
            // const { getDatabase } = database;
            const { getDatabase } = require('../config/database.config');
            const { Op } = require('sequelize')

            const { userId, conversationId } = data;


            const { Message, Drafts } = models;
            // const { Message, MessageAttachment, Drafts } = masterModels;


            const sequelize = getDatabase('read');
            const t = await sequelize.transaction();
            try {
                const draftCount = await Drafts.destroy({
                    where: {
                        userId,
                         conversationId:{
                            [Op.in]:conversationId
                        }
                    },
                    transaction:t,
                    force:true
                });

                const messageCount = await Message.destroy({
                    where: {
                        senderId:userId,
                        conversationId:{
                            [Op.in]:conversationId,
                        },
                        sentAt:null
                    },
                    transaction:t,
                    force:true
                });

                await t.commit();
                return { messageCount, draftCount};

            } catch (error) {
                await t.rollback();
                throw error;
            }

        },

        async createSaved(data) {

            const { messageId, userId } = data;
            const { Message, Saved } = models;

            // const actions = {
            //     'checkDraftsAndCreate': async ({ conversationId }) => {
            //         const draft = await Drafts.findByPk(messageId);
            //         if (!draft) throw new Error("Message not found in drafts");
            //         return await Saved.create({ messageId: draft.messageId, userId, status: status || 'In Progress', conversationId });
            //     },
            //     'createSaved': async ({ conversationId }) => {
            //         return await Saved.create({ messageId, userId, status: 'In Progress', conversationId })
            //     }
            // }

            const message = await Message.findByPk(messageId);
            const conversationId = message.conversationId;
            return await Saved.create({ messageId, userId, status: 'In Progress', conversationId });
            // if (!message || (message.sendAt && data.status == 'In Progress')) throw new Error("Invalid data to save the message");

            // const { sendAt } = message;
            // return await actions[sendAt ? 'checkDraftsAndCreate' : 'createSaved']({ conversationId: message.conversationId })

        },

        async updateSaved(data) {
            const { status, messageId } = data;
            const { Saved } = models;

            return await Saved.update({ status }, {
                where: { messageId }
            });


        },

        async deleteSaved(data) {
            const { messageId, userId } = data;
            const { Saved } = models;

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
            const { Message } = models;

            const { getDatabase } = require('../config/database.config');
            const sequelize = getDatabase('write');
            const t = await sequelize.transaction();
            try {
                const result = await Message.destroy({
                    where: {
                        id: messageId,
                        senderId: userId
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

            const types = {
                'drafts': models.Drafts,
                'saved': models.Saved,
                'threads': models.Threads,
                'message': models.Message,
            }
            return await types[model].findAndCountAll(options)

        },

        async findConversations(userId, filter) {
            const { conversationId, type, limit = 10, offset = 0, sortedBy } = filter;
            const { formatResults, buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { User, ConversationParticipant, Conversation } = models;
            // const where = {}
            const { Op } = require('sequelize');
            const { where, include, order } = await buildQueryConfig(userId, { ...filter, id: conversationId }, models, 'conversations')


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
            return { conversations: await formatResults(rows, { type: 'conversation-formatter' })({ userId, ConversationParticipant, Op }), total: Math.ceil(count / limit), page: parseInt(offset / limit) + 1 }
        },


        async findToggle(filter) {
            const { conversationId } = filter;
            const { Conversation } = models;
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
            const { Conversation, Message, MessageRead } = models;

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

            const { MessageRead, Message } = models;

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
            const { getDatabase } = require('../config/database.config');
            const sequelize = getDatabase('write');

            const { Conversation } = models;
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
            const { getDatabase } = require('../config/database.config');
            const sequelize = getDatabase('write');
            const { Conversation } = models;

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
            const { getDatabase } = require('../config/database.config');
            const sequelize = getDatabase('write');

            const { Conversation } = models;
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
            const { getDatabase } = require('../config/database.config');
            const sequelize = getDatabase('write');

            const { conversationId, members } = data;
            const { ConversationParticipant } = models;

            const t = await sequelize.transaction();

            try {

                const participantData = members.map(userId => ({
                    conversationId,
                    userId,
                }));

                await ConversationParticipant.bulkCreate(participantData, {
                    transaction: t
                });

                await t.commit();
                return { success: true, message: 'Members added successfully' };
            }
            catch (error) {
                t.rollback();
                throw error;
            }
        },

        async findMembers(filter) {

            const { limit = 10, offset = 0, userId } = filter;
            const { buildQueryConfig } = require('../helpers/queryBuilders.helper');
            const { where, include, order } = await buildQueryConfig(userId, filter, models, 'members')
            // const where = { organizationId }, include = [];
            // const { Op } = require('sequelize');

            // if (conversationId) include.push({ model: Conversation, where: { id: conversationId } })
            // if (advanceSearchField && ['createdAt', 'lastLoginAt'].includes(advanceSearchField)) where[advanceSearchField] = { [Op.between]: [new Date(fromDate), new Date(toDate)] }
            // if (searchParam) ['displayName', 'name'].forEach(key => where[key] = { [Op.iLike]: `%${searchParam}%` })

            const { rows, count } = await models.User.findAndCountAll({
                include,
                where,
                limit,
                offset,
                order
            });

            if (!rows) throw new Error('Failed to find the members');
            return { members: rows, total: Math.ceil(count / limit), page: parseInt((offset / limit)) + 1 };
        },

        async checkExistingDM(currentUserId, memberId) {

            const { Op, Sequelize } = require('sequelize');
            const existingDm = await models.Conversation.findOne({
                where: {
                    type: 'dm',
                },
                include: [
                    {
                        model: models.ConversationParticipant,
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
            const { Emoji } = models;
            return await Emoji.create(data)
        },

        async getEmojis() {
            const { Emoji } = models;
            return await Emoji.findAll()
        },

        async createAssociation(data) {
            const { MessageAssociation } = models;
            return await MessageAssociation.create(data)
        },

        async getEmojis() {
            const { Emoji } = models;
            return await Emoji.findAll()
        },

        async getMedia(userId, data) {
            const { formatResults, buildQueryConfig } = require('../helpers/queryBuilders.helper');

            const { where, include, order } = await buildQueryConfig(userId, data, models, 'messageAttachments')

            // const { Op } = require('sequelize');
            // const { MessageAttachment, User, Message, Conversation } = models;
            const { limit = 10, offset = 0 } = data;

            try {
                //     const messageWhere = {
                //         [Op.or]: [{ senderId: userId }, { receiverId: userId }],
                //         ...(conversationId && { conversationId }),
                //         createdAt: {
                //             [Op.between]: [fromDate, toDate]
                //         }
                //     };

                const { count, rows: attachments } = await models.MessageAttachment.findAndCountAll({
                    attributes: ['id', 'storageUri', 'mediaCategory', 'mimeType', 'createdAt'],
                    // include: [
                    //     {
                    //         model: Message,
                    //         as: 'message',
                    //         attributes: ['id', 'content', 'sentAt'],
                    //         where: messageWhere,
                    //         required: true,
                    //         include: [
                    //             {
                    //                 model: User,
                    //                 as: 'sender',
                    //                 attributes: ['id', 'displayName', 'avatarUrl'],
                    //                 ...(senderId && { where: { id: senderId } })
                    //             },
                    //             {
                    //                 model: Conversation,
                    //                 as: 'conversation',
                    //                 attributes: ['id', 'title'],
                    //             }
                    //         ]
                    //     }
                    // ],
                    // order: [[{ model: Message, as: 'message' }, sortedBy, 'DESC']],
                    include,
                    where,
                    order,
                    limit,
                    offset,
                    subQuery: false
                });

                // return formattedAttachments;

                return {
                    data: formatResults(attachments, { type: 'getMedia' })(),
                    // pagination: {
                    //     total: count,
                    //     totalPages: Math.ceil(count / limit),
                    //     currentPage: Math.floor(offset / limit) + 1,
                    //     pageSize: limit
                    // }

                    total: Math.ceil(count / limit), page: parseInt((offset / limit)) + 1
                };
            } catch (error) {
                logger.logger.error('Database query failed:' + error);
                throw new Error('Failed to retrieve message attachments');
            }
        },

        async createNewAdmin(data) {
            const { ConversationParticipant } = models;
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
            const { ConversationParticipant } = models;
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
            const { ConversationParticipant } = models;
            const { memberId, conversationId } = data;

            const affectedCount = await ConversationParticipant.destroy({
                where: {
                    userId: memberId,
                    conversationId
                }
            })
            return affectedCount;
        },

        async leaveConversation(data) {
            const { getDatabase } = require('../config/database.config');
            const sequelize = getDatabase('write');

            const { ConversationParticipant, Conversation } = models;
            const { memberId, conversationId, userId } = data;

            const t = await sequelize.transaction();

            try {
                const actions = memberId ? [
                    ConversationParticipant.update(
                        { role: 'admin' },
                        { where: { userId: memberId, conversationId }, transaction: t }
                    ),
                    ConversationParticipant.destroy(
                        { where: { userId, conversationId }, transaction: t }
                    ),
                    Conversation.update(
                        { createdBy: memberId },
                        { where: { id: conversationId }, transaction: t }
                    )
                ] : [
                    ConversationParticipant.destroy(
                        { where: { userId, conversationId }, transaction: t }
                    )
                ];

                const results = await Promise.all(actions);
                await t.commit();

                const affectedCount = memberId
                    ? results[0][0] + results[1] // updateCount + destroyCount
                    : results[0]; // destroyCount

                return { affectedCount, memberId };

            } catch (error) {
                await t.rollback();
                throw error;
            }
        },

        async getConversationDetails(userId, data) {

            const { Conversation, MessageAttachment, Message } = models;
            const result = await Conversation.findByPk(data.conversationId, {
                include: [
                    {
                        association: 'members',
                        attributes: ['role', 'joinedAt'],
                        include: ['members']
                    }
                ]
            })
            const attachments = await MessageAttachment.findAll({
                include: [
                    { model: Message, as: 'message', attributes: [['id', 'messageId']], where: { conversationId: data.conversationId } }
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

            const result = await models.Message.count({ where: { conversationId: messageObject.conversationId, [relativeField]: { [Op.lte]: messageObject[relativeField] } }, order: [[relativeField, 'ASC']] })
            return result;
        },

        async getMessageMetaInBulk({ messages }) {
            // const conversationId = messages?.[0]?.conversationId;
            const ids = messages.map(msg => msg.id);
            const sequelize = models.Message.sequelize;

            const rows = await sequelize.query(`
                SELECT t.offset, t."conversationId", t.id from message m JOIN (
                SELECT ROW_NUMBER() OVER (PARTITION BY "conversationId" ORDER BY "sentAt") AS offset, id, "conversationId"
                FROM message
                WHERE "sentAt" is not null
                ) t
                on m.id = t.id
                WHERE m.id IN (:msgId)
            `, {
                replacements: { msgId: ids },
                type: sequelize.QueryTypes.SELECT
            });

            return rows;
        }
    }
}

module.exports = { createConversationRepository };