const createNotificationCallerStrategy = container => {
    const notificationStrategy = container.resolve('notificationStrategy');
    const loggerWrapper = container.resolve('logger');
    const { logger } = loggerWrapper;

    return {
        async generateMessageNotification({ data, conversationRepository, io }) {
            const { conversationId, content } = JSON.parse(data);
            logger.info(`Handling the call of notification with ${JSON.stringify(data)}`)

            const conversationMeta = await conversationRepository.findConversations(process.env.AI_USER_ID, { conversationId });
            const conversationDetails = conversationMeta?.conversations?.[0];
            const unreadCount = await conversationRepository.countUnreadOfAllUsers({ conversationId })

            const lastMessage = content

            unreadCount.forEach(ele => {
                const dataToPass = { roomId: `user:${ele.userId}`, eventName: 'service:home-update', content: { ...conversationDetails, unreadCount: ele.unreadCount, lastMessage } };
                notificationStrategy.execute('socket', { io, data: dataToPass })
            })
        }
    }
}

module.exports = { createNotificationCallerStrategy };