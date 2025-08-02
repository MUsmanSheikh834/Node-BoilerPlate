function formatResults(result, options) {

    if (result.length === 0) return [];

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
            // console.log('transforming ', result, userId)
            const promises = result.map(async (conversation) => {

                let { id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId, description } = conversation;

                if (type === 'dm') {
                    const intermediate = await ConversationParticipant.findOne({ where: { [Op.and]: [{ conversationId: id }, { userId: { [Op.not]: userId } }] }, include: 'members' });
                    title = intermediate.members.displayName;
                }

                return {
                    id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId, description
                }
            })
            return await Promise.all(promises)
        }
    }

    //early return for drafts no readAt mapping required

    // else if (type) { // either thread or saved: need to map messages;
    //   result.map(element => ({

    //   }))
    // }
    return caller[type || 'message'];
}

const sortMeta = {
    'error': () => { throw new Error('Invalid fields to sort') },
    'conversationParticipants': () => ['createdAt', 'joinedAt', 'leftAt', 'mutedAt', 'archivedAt'],
    'messages': () => ['sentAt', 'editedAt', 'deletedAt', 'createdAt'],
    'messageReacts': () => ['reactedAt'],
    'messageReads': () => ['readAt'],
    'conversations': () => ['createdAt', 'lastMessageAt'],
    'messageAttachments': () => ['createAt', 'bytes', 'durationMs']
}

const parseSortBy = (field, sortBy) => {
    console.log('got this field', field)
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
    const { conversationId, status, unread, type, id } = options;
    const where = {};

    const whereFields = {
        'messages': () => ({ conversationId, status }),
        'conversations': () => ({ type, id })
    }

    Object.entries(whereFields[forModel]()).forEach(([key, value]) => {
        if (value) where[key] = value;
    })
    // if (conversationId) where.conversationId = conversationId;
    // if (status) where.status = status;

    if (forModel === 'messages' && unread !== undefined && type !== 'drafts') {
        // Add the read/unread filter to the include
        const lastInclude = include[include.length - 1];
        lastInclude.where.readAt = unread == false || unread === 'false' ? { [Op.not]: null } : null;
        // if (unread == false || unread === 'false') {
        //     // For read messages: readAt is NOT NULL
        //     lastInclude.where.readAt = { [Op.not]: null };
        // } else {
        //     // For unread messages: readAt IS NULL
        //     lastInclude.where.readAt = null;
        // }
    }

    return where;

}

async function buildQueryConfig(userId, options, models, forModel = 'messages') {

    const { Op } = require('sequelize');
    const { type, conversationId, sortedBy } = options;
    let include, where;

    const whereUpdater = {
        'messages': async () => {

            if (type) {
                include.pop();
                include = [{ model: models.Message, as: 'message', include, where, order: parseSortBy('messages', sortedBy) }];
                where = { userId }
            }

            if (!conversationId) {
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
                {
                    model: models.MessageRead,
                    where: { userId },
                    required: true,
                    order: parseSortBy('messageReads', sortedBy)
                }
            ]
            where = buildWhereClause(include, options, 'messages');
            await whereUpdater['messages']()
        },
        'conversations': () => {
            where = buildWhereClause(include, options, 'conversations')
            include = [{
                model: models.Conversation,
                where,
                order: parseSortBy('conversations', sortedBy),
                required: true
            }]
            console.log('conversations and fields ', where, include)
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

    console.log('returning this ', include, where)

    return { include, where, order: parseSortBy(forModel, sortedBy) }

}

module.exports = { buildQueryConfig, buildWhereClause, formatResults }