function formatResults(result, options) {
    if (result.length === 0) return () => []

    const { type } = options;

    const caller = {
        'drafts': () => result.map(element => {
            const { message, conversation, id } = element.toJSON();
            return { ...message, conversation, id }
        }
        ),
        'saved': () => result.map(element => {
            const { message, conversation, status } = element.toJSON();
            return { ...message, conversation, status }
        }
        ),
        'threads': () => result.map(element => {
            const { message, conversation, id } = element.toJSON();
            return { ...message, conversation, id }
        }
        ),
        'message': () => result.map(element => {
            const { MessageReads, message, parentMessage = {}, ...other } = element.toJSON();
            const attachmentLength = parentMessage?.attachments?.length || 0;
            return type ? { ...other, ...message, readAt: MessageReads?.[0]?.readAt, parentMessage: { ...parentMessage, attachmentLength } } : { ...other, readAt: MessageReads?.[0]?.readAt || null, parentMessage: { ...parentMessage, attachmentLength } }
        }),
        'conversation-formatter': async function ({ userId, ConversationParticipant, Op }) {
            const promises = result.map(async (conversation) => {

                let { id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId, description, toggle, createdBy, imageUrl, creator, users, draft, messages, pinMessages } = conversation;

                if (type === 'dm') {
                    const intermediate = await ConversationParticipant.findOne({ where: { [Op.and]: [{ conversationId: id }, { userId: { [Op.not]: userId } }] }, include: 'members' });
                    title = intermediate.members.displayName;
                }

                return {
                    id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId, description, toggle, createdBy, imageUrl, creator, membersCount: users.length, draft: draft?.message, messages, pinMessages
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
        })),
        'unread-with-conversation': () => {

            const unreadMap = result.unreadMsgs.reduce((acc, item) => {
                const { conversationId, unreadCount } = item.toJSON();
                acc[conversationId] = unreadCount;
                return acc;
            }, {});

            const lastMessageMap = result.lastMessages.reduce((acc, item) => {
                const { conversationId, content } = item;
                if (!acc[conversationId]) acc[conversationId] = {}
                acc[conversationId].lastMessage = content;
                return acc;
            }, {});


            // Merge unread counts into conversations
            return result.conversations.map(conv => ({
                ...conv, // or spread directly if it's plain object already
                unreadCount: unreadMap[conv.id] || 0,
                lastMessage: lastMessageMap[conv.id]?.lastMessage || ''
            }));

        },
        'members': () => result.map(member => {
            const { conversations, 'conversation-participants': conversationParticipant, ...other } = member.toJSON();
            const participationDetails = conversations?.[0]?.['conversation-participant'] || conversationParticipant?.[0];
            return { ...other, participationDetails }
        })
    }

    return caller[type || 'message'];
}

module.exports = { formatResults };