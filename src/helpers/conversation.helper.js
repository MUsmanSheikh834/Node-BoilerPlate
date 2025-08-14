// conversations is array
function recentConversations(conversations, type) {
    return conversations
        .filter(c => c.type == type)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5)
}

module.exports = { recentConversations };