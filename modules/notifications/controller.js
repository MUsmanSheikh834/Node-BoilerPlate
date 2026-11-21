// Translates HTTP -> notificationMediator.method(actor, { params, query, body }); no logic here.
const call = (method) => async (request, reply) => {
    const mediator = request.server.container.resolve('notificationMediator');
    const result = await mediator[method](request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
};

const notificationController = {
    listNotifications: call('listNotifications'),
    getUnreadCount: call('getUnreadCount'),
    markRead: call('markRead'),
    markAllRead: call('markAllRead'),
    getPreferences: call('getPreferences'),
    updatePreferences: call('updatePreferences'),
    registerDevice: call('registerDevice'),
    unregisterDevice: call('unregisterDevice'),
    sendNotification: call('sendNotification'),
    getStats: call('getStats')
};

module.exports = notificationController;
