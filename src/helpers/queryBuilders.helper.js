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

    const { Op, literal } = require('sequelize');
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
            Object.entries({ conversationId, editedAt, id: messageId }).forEach(([key, value]) => { if (value) primaryWhere[key] = value })

            const sentAtVal = type && type === 'drafts' ? { [Op.is]: null } : { [Op.not]: null }

            if (searchParam) primaryWhere.content = { [Op.iLike]: `%${searchParam}%` }
            if (sentAt) primaryWhere.sentAt = { [Op.and]: [sentAtVal, sentAt] }
            else primaryWhere.sentAt = sentAtVal // only sent messages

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

            primaryWhere.organizationId = organizationId;

            return primaryWhere;
        },
        'messageAttachments': () => {
            const primaryWhere = {}

            if (advanceSearchField && searchableFields['messageAttachments'].includes(advanceSearchField)) primaryWhere[advanceSearchField] = { [Op.between]: [new Date(fromDate), new Date(toDate)] }
            if (options.mediaCategory) primaryWhere.mediaCategory = options.mediaCategory;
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

    const { Op, literal } = require('sequelize');
    const { type, conversationId, sortedBy, status } = options;
    let include = [], where = {};

    const whereUpdater = {
        'messages': async () => {

            if (type) {
                include.pop();
                include = [
                    { model: models.Message, as: 'message', include, where, order: parseSortBy('messages', sortedBy) },
                    { model: models.Conversation, as: 'conversation', include: [{ model: models.User, as: 'creator', attributes: ['id', 'displayName', 'avatarUrl'] }], order: parseSortBy('conversations', sortedBy) }
                ];
                type === 'saved' && status ? where = { userId, status } : where = { userId }
            }
            // else {
            //     include.push({ model: models.MessageAssociation, as: 'reaction', attributes: ['userId', 'associationType', 'emoji'], required: false, include: [{ model: models.Emoji, as: 'emojiDetails' }, { model: models.User, as: 'reactedUser', attributes: ['displayName', 'avatarUrl'] }] })
            // }

            if (!conversationId && type !== 'threads') {
                const conversations = await models.ConversationParticipant.findAll({ where: { userId }, attributes: ['conversationId'], order: parseSortBy('conversationParticipants') })
                where.conversationId = conversations.map(ele => ele.conversationId)
            }
        },
        'pass': () => { }
    }

    const primaryInclude = {
        'messages': async () => {

            include = []
            if (type) {
                include.push(...[{
                    model: models.Message, as: 'parentMessage', include: [
                        { model: models.User, as: 'sender', attributes: ['id', 'displayName', 'avatarUrl', 'bio'] },
                        { model: models.MessageAttachment, as: 'attachments', attributes: ['storageUri', 'mediaCategory', 'mimeType'] },
                        { model: models.MessageRead, attributes: [], where: { userId }, required: true }
                    ],
                    required: false, subQuery: false
                },
                {
                    model: models.MessageAssociation, as: 'reaction', attributes: ['userId', 'associationType', 'emoji'], required: false,
                    include: [
                        { model: models.Emoji, as: 'emojiDetails' },
                        { model: models.User, as: 'reactedUser', attributes: ['displayName', 'avatarUrl'] }
                    ]
                }])
            }

            include = [
                { model: models.MessageAttachment, as: 'attachments', order: parseSortBy('messageAttachments', sortedBy) },
                { model: models.User, as: 'sender', attributes: ['id', 'displayName', 'avatarUrl'] },
                {
                    model: models.MessageRead,
                    where: { userId },
                    required: false,
                    order: parseSortBy('messageReads', sortedBy)
                }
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
            // subquery false making trouble
            // { model: models.Drafts, as: 'draft', where: { userId }, include: [{ model: models.Message, as: 'message' }], required: false },
            { model: models.Drafts, as: 'draft', where: { userId }, required: false, include: [{ model: models.Message, as: 'message' }] },
            // { model: models.PinMessage, as: 'pinMessages', include: [{ model: models.Message, as: 'message', required: true, subQuery: false, include: [{ model: models.MessageRead, attributes: [], where: { userId }, required: true, subQuery: false }] }, { model: models.User, as: 'pinner', attributes: ['id', 'displayName', 'avatarUrl'] }], required: false },
            { model: models.User, as: 'creator', attributes: ['id', 'displayName', 'avatarUrl'] },
            { model: models.User, as: 'users', attributes: ['id'] }
            ]
        },
        'members': () => {
            where = buildWhereClause(include, options, 'members')
            if (conversationId) include.push({ model: models.Conversation, where: { id: conversationId } })
            if (options.excludedConversation) {
                include.push({ model: models.ConversationParticipant, paranoid: false, where: { conversationId: options.excludedConversation }, attributes: [['joinedAt', 'excludedJoinedAt'], 'role', ['leftAt', 'excludedLeftAt']], required: false });
            }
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


    return { include, where, order: parseSortBy(forModel, sortedBy) }

}

module.exports = { buildQueryConfig, buildWhereClause }