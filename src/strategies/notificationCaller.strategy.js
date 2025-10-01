const createNotificationCallerStrategy = container => {
    const notificationStrategy = container.resolve('notificationStrategy');
    const loggerWrapper = container.resolve('logger');
    const { logger } = loggerWrapper;

    const strategies = {
        async generateMessageNotification(data) {
            const { conversationRepository, logger: loggerObj } = container.resolveAll();
            const { logger } = loggerObj
            const { conversationId, content } = JSON.parse(data);
            logger.info(`Handling the call of notification with ${JSON.stringify(data)}`)

            logger.debug('Finding conversation meta and unread count')
            const conversationMeta = await conversationRepository.findConversations(process.env.AI_USER_ID, { conversationId });
            const conversationDetails = conversationMeta?.conversations?.[0];
            const unreadCount = await conversationRepository.countUnreadOfAllUsers({ conversationId })

            const lastMessage = content;
            const payload = { title: conversationDetails.title || 'New Message', body: `${data?.sender?.displayName + ':' || ''}${lastMessage}` || 'You have a new message' };

            for (const ele of unreadCount) {
                const dataToPass = { roomId: `user:${ele.userId}`, eventName: 'service:home-update', content: { ...conversationDetails, unreadCount: ele.unreadCount, lastMessage } };

                strategies.generateSocketNotification(dataToPass)

                await strategies.generateFcmNotification({ userId: ele.userId, payload, data: dataToPass })

            }
        },
        generateSocketNotification(data) {

            logger.info('Generating socket notification')
            const io = container.resolve('io');
            notificationStrategy.execute('socket', { io, data })
            logger.info('Socket notification generated')

        },
        async generateFcmNotification({ userId, payload, data }) {

            logger.info('Generating FCM notification')
            try {

                logger.debug('Finding user devices for FCM notification')
                const userService = container.resolve('userService');
                const firebase = container.resolve('firebase');
                const userDevices = await userService.getUserDevice({ userId })

                if (!userDevices || userDevices.length === 0) {
                    logger.warn(`No devices found for user ${userId}, skipping FCM notification`)
                    return;
                }

                const failedTokens = await firebase.collectivePush({ tokens: userDevices.map(device => device?.fcmToken), payload, data })
                if (failedTokens.length <= 0) logger.debug('notification sent to all tokens')
                else {
                    let errors = '';
                    failedTokens.forEach(ele => errors = errors + ele.message)
                    logger.error('Failed to send notifications to these devices ' + failedTokens.length + '\n' + errors)

                }

                logger.info('FCM notification generated')

            } catch (err) {
                logger.error('Error generating FCM notification ' + err)
                throw err
            }
        },
        async generateTestNotification(userId) {
            logger.info(`Generating test notification for user ${userId}`);
            const payload = { title: 'Conclave Things', body: 'Brainstorm with conclavity' };
            await strategies.generateFcmNotification({ userId, payload, data: { content: 'Make the most of your smartest colleague' } });
            logger.info(`Generateddddd test notification for user ${userId}`);

        }
    }

    return strategies;

}

module.exports = { createNotificationCallerStrategy };