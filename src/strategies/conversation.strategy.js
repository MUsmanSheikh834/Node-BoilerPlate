const createConversationStrategy = deps => {
    const { replicaModels } = deps.models;
    return {
        async createConversation(params) {
            const { data, userId } = params;
            // checking if all members are of the same organization
            const rawMembers = await params.findMembers({ ...data, limit: null }) || [];
            const members = new Set(rawMembers.members.map(ele => ele.id))
            const membersToAdd = data.members;

            if (data.type !== 'ideation' && !membersToAdd.every(mem => members.has(mem.id))) throw new Error("Cannot add members of other organization");

            const action = {
                'dm': async () => {
                    if (membersToAdd.length != 1) throw new Error('DM(s) should contain exactly 2 members, including user')
                    const existingDm = await params.checkExistingDM(userId, data.members[0].id);
                    if (existingDm) {
                        throw new Error('A direct message conversation already exists.');
                    }
                    return await params.createConversation(userId, data);
                },
                'conclave': async () => await params.createConversation(userId, data),
                'ideation': async () => await params.createConversation(userId, data)
            }

            return action;
        },

        async getHomePage(params) {
            const { data, userId } = params;
            const { filter = 'threads', limit = 10, offset = 0, sortedBy } = data;
            const filterActions = {
                'threads': async () => {
                    if (!limit) return await params.getConversations(userId, data)
                    else {
                        const rawDataConclave = await params.getConversations(userId, { ...data, type: 'conclave', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })
                        const rawDataIdeation = await params.getConversations(userId, { ...data, type: 'ideation', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })

                        const conversations = [...rawDataConclave?.conversations, ...rawDataIdeation?.conversations]

                        return { conversations, total: 1, page: 1 }
                    }
                },
                'media': async () => await params.getMedia(userId, data),
                'savedAndDrafts': async () => await params.getMessages(userId, { ...data, limit, offset, type: filter })
            }

            return filterActions;
        },

        async validateAssociation(params) {
            const { messageId, conversationId, userId } = params.data;
            const { ConversationParticipant, Conversation } = replicaModels;

            const { rows } = await params.findMessages('message', {
                include: [
                    { model: Conversation, as: 'conversation', include: [{ model: ConversationParticipant, as: 'members', where: { userId } }] }
                ],
                where: { id: messageId }
            })
            if (!rows || rows.length <= 0) throw new Error('Corresponding message not found')

            const messageDetails = rows[0];

            if (messageDetails.conversation.members[0].userId !== userId || messageDetails.conversation.id !== conversationId) throw new Error('Unauthorized');
        },
        async getMessageForMeta(params) {
            const { messageId, messageDetails, findMessages } = params;
            if (!messageDetails) {
                const { rows } = await findMessages('message', { where: { id: messageId } })

                if (!rows || rows.length <= 0) throw new Error("No such message found");
                return rows[0].toJSON();
            }
            else return { ...messageDetails }
        }
    }
}

module.exports = { createConversationStrategy }