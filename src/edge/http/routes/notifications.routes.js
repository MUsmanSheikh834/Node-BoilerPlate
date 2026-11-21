const notificationController = require('../controllers/notification.controller');

const security = [{ bearerAuth: [] }];
const tags = ['notifications'];

// Mounted at /api/v1/notifications. Every route needs a Bearer JWT; ownership / admin checks live in the mediator.
const notificationsRoutes = async (fastify) => {
  fastify.get('/', {
    schema: { description: 'List my notifications (paginated, ?unread=true)', tags, security, querystring: { $ref: 'notificationListQuery#' }, response: { 200: { $ref: 'notificationListResponse#' } } }
  }, notificationController.listNotifications);

  fastify.get('/unread-count', {
    schema: { description: 'Count my unread notifications', tags, security, response: { 200: { $ref: 'notificationCountResponse#' } } }
  }, notificationController.getUnreadCount);

  fastify.post('/read-all', {
    schema: { description: 'Mark all my notifications as read', tags, security, response: { 200: { $ref: 'notificationActionResponse#' } } }
  }, notificationController.markAllRead);

  fastify.get('/preferences', {
    schema: { description: 'Get my notification preferences', tags, security, response: { 200: { $ref: 'notificationPreferencesResponse#' } } }
  }, notificationController.getPreferences);

  fastify.put('/preferences', {
    schema: { description: 'Update my notification preferences and quiet hours', tags, security, body: { $ref: 'notificationPreferencesUpdate#' }, response: { 200: { $ref: 'notificationPreferencesResponse#' } } }
  }, notificationController.updatePreferences);

  fastify.post('/devices', {
    schema: { description: 'Register a push token for the current user', tags, security, body: { $ref: 'notificationDeviceRegister#' }, response: { 200: { $ref: 'notificationActionResponse#' } } }
  }, notificationController.registerDevice);

  fastify.delete('/devices', {
    schema: { description: 'Remove a push token of the current user', tags, security, body: { $ref: 'notificationDeviceRegister#' }, response: { 200: { $ref: 'notificationActionResponse#' } } }
  }, notificationController.unregisterDevice);

  fastify.post('/admin/send', {
    schema: { description: 'Admin: send a notification to users', tags, security, body: { $ref: 'notificationSend#' }, response: { 200: { $ref: 'notificationSendResponse#' } } }
  }, notificationController.sendNotification);

  fastify.get('/admin/stats', {
    schema: { description: 'Admin: delivery statistics', tags, security, querystring: { $ref: 'notificationStatsQuery#' }, response: { 200: { $ref: 'notificationStatsResponse#' } } }
  }, notificationController.getStats);

  fastify.patch('/:notificationId/read', {
    schema: {
      description: 'Mark one of my notifications as read', tags, security,
      params: { type: 'object', required: ['notificationId'], properties: { notificationId: { type: 'string', format: 'uuid' } } },
      response: { 200: { $ref: 'notificationResponse#' } }
    }
  }, notificationController.markRead);
};

module.exports = notificationsRoutes;
module.exports.meta = { tag: 'notifications', description: 'Notification inbox, preferences and admin tools' };
