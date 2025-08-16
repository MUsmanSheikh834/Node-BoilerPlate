function adminRights(userId, memberId, members) {
    if ([userId, memberId].some(id => !members.some(m => m.id === id)) || !members.find(m => m.id === userId)?.role === 'admin') {
        throw new Error('Cannot REMOVE admin of others\'s conversation or user must be admin');
    }

    if (members[0].conversations[0].createdBy === memberId) throw new Error('Cannot dismiss original admin');
}

module.exports = { adminRights };