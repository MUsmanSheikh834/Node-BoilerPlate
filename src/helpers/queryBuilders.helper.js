function formatResults(result, options) {
    if (result.length === 0) return (options.type === 'conversation-formatter' || options.type === 'getMedia') ? () => [] : [];

    const { type } = options;

    const caller = {
        'drafts': result.map(element => {
            const { message, id } = element.toJSON();
            return { ...message, id }
        }
        ),
        'saved': result.map(element => {
            const { message, status } = element.toJSON();
            return { ...message, status }
        }
        ),
        'threads': result.map(element => {
            const { message, id } = element.toJSON();
            return { ...message, id }
        }
        ),
        'message': result.map(element => {
            const { MessageReads, message, ...other } = element.toJSON();
            return type ? { ...other, ...message, readAt: MessageReads?.[0]?.readAt } : { ...other, readAt: MessageReads?.[0]?.readAt || null }
        }),
        'conversation-formatter': async function ({ userId, ConversationParticipant, Op }) {
            const promises = result.map(async (conversation) => {
                let { id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId, description, toggle, createdBy, imageUrl, creator, users, draft, messages } = conversation;

                if (type === 'dm') {
                    const intermediate = await ConversationParticipant.findOne({ where: { [Op.and]: [{ conversationId: id }, { userId: { [Op.not]: userId } }] }, include: 'members' });
                    title = intermediate.members.displayName;
                }

                return {
                    id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId, description, toggle, createdBy, imageUrl, creator, membersCount: users.length, draft: draft?.message, messages
                }
            })
            return await Promise.all(promises)
        },
        'getMedia': () => result.map(attachment => ({
            id: attachment.id,
            storageUri: attachment.storageUri,
            mediaCategory: attachment.mediaCategory,
            mimeType: attachment.mimeType,
            createdAt: attachment.createdAt,
            message: {
                id: attachment.message.id,
                content: attachment.message.content,
                sentAt: attachment.message.sentAt,
                sender: attachment.message.sender ? {
                    id: attachment.message.sender.id,
                    displayName: attachment.message.sender.displayName,
                    avatarUrl: attachment.message.sender.avatarUrl
                } : null
            },
            conversation: attachment.message.conversation || {}
        }))
    }

    return caller[type || 'message'];
}

const sortMeta = {
    'error': () => { throw new Error('Invalid fields to sort') },
    'conversationParticipants': () => ['createdAt', 'joinedAt', 'leftAt', 'mutedAt', 'archivedAt'],
    'messages': () => ['sentAt', 'editedAt', 'deletedAt', 'createdAt'],
    'messageReacts': () => ['reactedAt'],
    'messageReads': () => ['readAt'],
    'conversations': () => ['createdAt', 'lastMessageAt'],
    'messageAttachments': () => ['createdAt', 'bytes', 'durationMs'],
    'members': () => ['createdAt', 'lastLoginAt', 'updatedAt']
}

const parseSortBy = (field, sortBy) => {

    const sortableFields = sortMeta[field]() || sortMeta['error']();
    if (!sortBy) return [['createdAt', 'ASC']]; // Default sort

    return sortBy.split(',').map((field) => {
        const isDesc = field.startsWith('-');
        const fieldName = isDesc ? field.slice(1) : field;

        if (!sortableFields.includes(fieldName)) {
            // throw new Error(`Invalid sort field: ${fieldName}`);
            return [['createdAt', 'ASC']];
        }

        return [fieldName, isDesc ? 'DESC' : 'ASC'];
    });
};

function buildWhereClause(include, options, forModel) {

    const { Op } = require('sequelize');
    const { conversationId, organizationId, sentAt, editedAt, unread, type, id, advanceSearchField, fromDate, toDate, searchParam, messageId } = options;

    const searchableFields = {
        'messages': ['sentAt', 'editedAt', 'createdAt', 'updatedAt'],
        'conversations': ['createdAt', 'lastMessageAt', 'updatedAt'],
        'members': ['createdAt', 'lastLoginAt', 'updatedAt'],
        'messageAttachments': ['createdAt', 'updatedAt']
    }

    const whereFields = {
        'messages': () => {
            const primaryWhere = {}
            Object.entries({ conversationId, sentAt, editedAt, id: messageId }).forEach(([key, value]) => { if (value) primaryWhere[key] = value })

            if (searchParam) primaryWhere.content = { [Op.iLike]: `%${searchParam}%` }

            return searchableFields['messages'].includes(advanceSearchField) ? { [advanceSearchField]: { [Op.between]: [new Date(fromDate), new Date(toDate)] }, ...primaryWhere } : primaryWhere
        },
        'conversations': () => {
            const primaryWhere = {};
            Object.entries({ type, id }).forEach(([key, value]) => { if (value) primaryWhere[key] = value })

            if (searchParam) primaryWhere[Op.or] = ['title', 'description'].map(key => ({ [key]: { [Op.iLike]: `%${searchParam}%` } }))

            return searchableFields['conversations'].includes(advanceSearchField) ? { [advanceSearchField]: { [Op.between]: [new Date(fromDate), new Date(toDate)] }, ...primaryWhere } : primaryWhere
        },
        'members': () => {
            const primaryWhere = {}

            if (advanceSearchField && searchableFields['members'].includes(advanceSearchField)) primaryWhere[advanceSearchField] = { [Op.between]: [new Date(fromDate), new Date(toDate)] }
            if (searchParam) primaryWhere[Op.or] = ['name', 'displayName'].map(key => ({ [key]: { [Op.iLike]: `%${searchParam}%` } }))
            // if (options.excluded) primaryWhere.conversationId = { [Op.ne]: conversationId }

            primaryWhere.organizationId = organizationId;

            return primaryWhere;
        },
        'messageAttachments': () => {
            const primaryWhere = {}

            if (advanceSearchField && searchableFields['messageAttachments'].includes(advanceSearchField)) primaryWhere[advanceSearchField] = { [Op.between]: [new Date(fromDate), new Date(toDate)] }

            return primaryWhere;
        }
    }

    const where = whereFields[forModel]();

    if (forModel === 'messages' && unread !== undefined && type !== 'drafts') {
        // Add the read/unread filter to the include
        const lastInclude = include[include.length - 1];
        lastInclude.where.readAt = unread == false || unread === 'false' ? { [Op.not]: null } : null;

    }

    return where;

}

async function buildQueryConfig(userId, options, models, forModel = 'messages') {

    const { Op } = require('sequelize');
    const { type, conversationId, sortedBy, status = 'In Progress' } = options;
    let include = [], where = {};

    const whereUpdater = {
        'messages': async () => {

            if (type) {
                include.pop();
                include.push({ model: models.Conversation, as: 'conversation', attributes: ['id', 'title', 'description', 'imageUrl', 'createdAt', 'createdBy'] })
                include = [{ model: models.Message, as: 'message', include, where, order: parseSortBy('messages', sortedBy) }];
                type === 'saved' && status ? where = { userId, status } : where = { userId }
            }
            else {
                include.push({ model: models.MessageAssociation, as: 'reaction', attributes: ['userId', 'associationType', 'emoji'], required: false })
            }

            if (!conversationId && type !== 'threads') {
                const conversations = await models.ConversationParticipant.findAll({ where: { userId }, attributes: ['conversationId'], order: parseSortBy('conversationParticipants') })
                where.conversationId = conversations.map(ele => ele.conversationId)
            }
        },
        'pass': () => { }
    }

    const primaryInclude = {
        'messages': async () => {

            include = [
                { model: models.MessageAttachment, as: 'attachments', order: parseSortBy('messageAttachments', sortedBy) },
                { model: models.User, as: 'sender', attributes: ['id', 'displayName', 'avatarUrl'] },
                { model: models.Message, as: 'parentMessage', include: [{ model: models.User, as: 'sender', attributes: ['id', 'displayName', 'avatarUrl', 'bio'] }], required: false },
                {
                    model: models.MessageRead,
                    where: { userId },
                    required: true,
                    order: parseSortBy('messageReads', sortedBy)
                },
            ]
            where = buildWhereClause(include, options, 'messages');
            await whereUpdater['messages']()
        },
        'conversations': () => {
            where = buildWhereClause(include, options, 'conversations');
            order = parseSortBy('conversations', sortedBy);
            // include = []
            include = [{
                model: models.ConversationParticipant,
                as: 'members',
                where: { userId },
                required: true,
                // limit, offset
            },
            // { model: models.Message, as: 'messages', attributes: ['content'], where: { [Op.not]: { sentAt: null } }, limit:1, order: [['sentAt', 'DESC']] }, // can't use limit
            { model: models.Drafts, as: 'draft', where: { userId }, include: [{ model: models.Message, as: 'message' }], required: false },
            { model: models.User, as: 'creator', attributes: ['id', 'displayName', 'avatarUrl'] },
            { model: models.User, as: 'users', attributes: ['id'] }
            ]
        },
        'members': () => {
            where = buildWhereClause(include, options, 'members')
            if (conversationId) include.push({ model: models.Conversation, where: { id: conversationId } })
            if (options.excludedConversation) include.push({ model: models.ConversationParticipant, where: { conversationId: options.excludedConversation }, attributes: [['joinedAt', 'excludedJoinedAt']], required: false })
        },
        'messageAttachments': async () => {
            const messageWhere = {}
            const conversations = await models.ConversationParticipant.findAll({ where: { userId }, attributes: ['conversationId'], order: parseSortBy('conversationParticipants') })
            messageWhere.conversationId = conversations.map(ele => ele.conversationId)
            Object.assign(messageWhere, buildWhereClause(include, options, 'messages'))

            where = buildWhereClause(include, options, 'messageAttachments')

            include = [
                {
                    model: models.Message,
                    as: 'message',
                    attributes: ['id', 'content', 'sentAt'],
                    where: messageWhere,
                    required: true,
                    include: [
                        {
                            model: models.User,
                            as: 'sender',
                            attributes: ['id', 'displayName', 'avatarUrl'],
                            ...(options.senderId && { where: { id: options.senderId } })
                        },
                        {
                            model: models.Conversation,
                            as: 'conversation',
                            attributes: ['id', 'title'],
                        }
                    ]
                }
            ];
        }
    }

    await primaryInclude[forModel]();


    // let include = [
    //     { model: models.MessageAttachment, as: 'attachments', order: parseSortBy('messageAttachments', sortedBy) },
    //     {
    //         model: models.MessageRead,
    //         where: { userId },
    //         required: true,
    //         order: parseSortBy('messageReads', sortedBy)
    //     }
    // ]


    // else {
    //     where = { ...where, [Op.or]: [{ senderId: userId }, { receiverId: userId }] }
    // }

    return { include, where, order: parseSortBy(forModel, sortedBy) }

}

module.exports = { buildQueryConfig, buildWhereClause, formatResults }