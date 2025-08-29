function adminRights(userId, memberId, members) {
    console.log(userId)
    console.log(memberId,"mne")
    if (
        [userId, memberId].some(id => !members.some(m => m.id === id)) ||
        members.find(m => m.id === userId)?.conversations?.[0]?.['conversation-participant']?.role !== 'admin'
    ) {
        throw new Error("Any of the provided users do not belongs to this conversation or user not admin");
    }

    if (members[0].conversations[0].createdBy === memberId) throw new Error('Cannot dismiss original admin');
}

module.exports = { adminRights };