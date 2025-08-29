const createConversationStrategy = container => {
    const { replicaModels } = container.resolve('models');
    return {
        async validateParticipation(params) {
            const { data, userId } = params;
            const conversationRepository = container.resolve('conversationRepository')

            // checking if all members are of the same organization
            const rawMembers = await conversationRepository.findMembers({ ...data, limit: null }) || [];
            const members = new Set(rawMembers.members.map(ele => ele.id))
            const membersToAdd = data.members;

            if (data.type !== 'ideation' && !membersToAdd.every(mem => members.has(mem.id))) throw new Error("Cannot add members of other organization");
        },

        async createConversation(params) {
            const { data, userId } = params;
            const conversationRepository = container.resolve('conversationRepository')
            const membersToAdd = data.members;

            const action = {
                'dm': async () => {
                    if (membersToAdd.length != 1) throw new Error('DM(s) should contain exactly 2 members, including user')
                    const existingDm = await conversationRepository.checkExistingDM(userId, data.members[0].id);
                    if (existingDm) {
                        throw new Error('A direct message conversation already exists.');
                    }
                    return await conversationRepository.createConversation(userId, data);
                },
                'conclave': async () => await conversationRepository.createConversation(userId, data),
                'ideation': async () => await conversationRepository.createConversation(userId, data)
            }

            return action;
        },

        async getHomePage(params) {
            const { data, userId } = params;
            const { filter = 'threads', limit = 10, offset = 0, sortedBy } = data;
            const conversationRepository = container.resolve('conversationRepository')

            const filterActions = {
                'threads': async () => {
                    if (!limit) return await conversationRepository.getConversations(userId, data)
                    else {
                        const rawDataConclave = await conversationRepository.getConversations(userId, { ...data, type: 'conclave', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })
                        const rawDataIdeation = await conversationRepository.getConversations(userId, { ...data, type: 'ideation', limit: limit / 2, sortedBy: sortedBy || '-lastMessageAt' })

                        const conversations = [...rawDataConclave?.conversations, ...rawDataIdeation?.conversations]

                        return { conversations, total: 1, page: 1 }
                    }
                },
                'media': async () => await conversationRepository.getMedia(userId, data),
                'savedAndDrafts': async () => await conversationRepository.getMessages(userId, { ...data, limit, offset, type: filter })
            }

            return filterActions;
        },

        async validateAssociation(params) {
            const { messageId, conversationId, userId } = params;
            const { ConversationParticipant, Conversation } = replicaModels;

            const conversationRepository = container.resolve('conversationRepository')

            const { rows } = await conversationRepository.findMessages('message', {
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
        },

        async validateAndGiveMembers(data) {
            const { adminRights } = require('../helpers/validation.helper');
            const { userId, newAdminId } = data;

            const conversationRepository = container.resolve('conversationRepository')
            const membersData = await conversationRepository.findMembers({ ...data, limit: null, offset: 0 });
            const members = membersData.members;

            adminRights(userId, newAdminId, members);

            return members;
        },

        async createNewAdmin(data) {
            const { members, newAdminId } = data;
            const updatedMember = members.find(member => member.id === newAdminId).toJSON();
            const { joinedAt, role } = updatedMember.conversations?.[0]?.['conversation-participant']
            if (role === 'admin') throw new Error('User already admin');

            const conversationRepository = await container.resolve('conversationRepository');
            const result = await conversationRepository.createNewAdmin(data);

            if (result !== 1) throw new Error('failed to create admin, corresponding member not found')
            else return { ...updatedMember, joinedAt }
        },

        async removeAdmin(data) {
            const { members, adminId } = data;
            const adminToRemove = members.find(member => member.id === adminId).toJSON()
            const { joinedAt, role } = adminToRemove.conversations?.[0]?.['conversation-participant'];

            if (role === 'member') throw new Error('User already member');

            const conversationRepository = await container.resolve('conversationRepository');

            const result = await conversationRepository.removeAdmin(data);
            if (result !== 1) throw new Error("No admin removed, corresponding user not found")

            return { ...adminToRemove, joinedAt }
        },

        async removeMember({ members, memberId }) {
            const memberToRemove = members.find(member => member.id === memberId).toJSON()
            const { joinedAt } = memberToRemove.conversations?.[0]?.['conversation-participant'];
            const conversationRepository = await container.resolve('conversationRepository');

            const result = await conversationRepository.removeMember(data);
            if (result !== 1) throw new Error("No member removed, corresponding user not found")

            return { ...memberToRemove, joinedAt };
        }
    }
}

module.exports = { createConversationStrategy }