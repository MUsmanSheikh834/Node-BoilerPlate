
const createNotificationCallerStrategy = container => {
    const loggerWrapper = container.resolve('logger');
    const { logger } = loggerWrapper;
    return {
        async generateMessageNotification(data) {
            const { coversationRepository, io } = container.resolveAll();
            logger.info(`Handling the call of notification with ${JSON.stringify(data)}`)
            /*
            1 - destructure the data to get conversationId
            2 - get all members of the conversation
            3 - find home page details corresponding to each conversation
            4 - broadcast to each room of the participants
             */
        }
    }
}

module.exports = { createNotificationCallerStrategy };