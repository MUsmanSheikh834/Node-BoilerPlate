function adminRights({ userId, memberId, members, conversation }) {
    console.log('these are the details', userId, memberId, members, conversation)
    if (
        [userId, memberId].some(id => !members.some(m => m.id === id)) ||
        members.find(m => m.id === userId)?.participationDetails.role !== 'admin'
    ) {
        throw new Error("Any of the provided users do not belongs to this conversation or user not admin");
    }

    if (conversation?.createdBy === memberId) throw new Error('Cannot dismiss original admin');
}

module.exports = { adminRights };