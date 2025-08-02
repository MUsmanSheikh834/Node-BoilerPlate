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

function buildWhereClause(include, options) {

    const { Op } = require('sequelize');
    const { conversationId, status, unread, type } = options;
    const where = {};

    Object.entries({ conversationId, status }).forEach(([key, value]) => {
        if (value) where[key] = value;
    })
    // if (conversationId) where.conversationId = conversationId;
    // if (status) where.status = status;

    if (unread !== undefined && type !== 'drafts') {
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

async function buildQueryConfig(userId, options, models) {

    const { Op } = require('sequelize');
    const { type, conversationId } = options;

    let include = [
        'attachments',
        {
            model: models.MessageRead,
            where: { userId },
            required: true
        }
    ]

    let where = buildWhereClause(include, options);

    if (type) {
        include.pop();
        include = [{ model: models.Message, as: 'message', include, where }];
        where = { userId }
    }

    if (!conversationId) {
        const conversations = await models.ConversationParticipant.findAll({ where: { userId }, attributes: ['conversationId'] })
        where.conversationId = conversations.map(ele => ele.conversationId)
    }
    // else {
    //     where = { ...where, [Op.or]: [{ senderId: userId }, { receiverId: userId }] }
    // }

    return { include, where }

}

module.exports = { buildQueryConfig, buildWhereClause, formatResults }