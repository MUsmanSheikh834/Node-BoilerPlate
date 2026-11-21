const { createNotificationMediator } = require('../../../src/mediators/notification.mediator');
const { ForbiddenError, UnauthorizedError } = require('../../../src/utils/errors');

describe('NotificationMediator authorization', () => {
  const owner = { id: 'u1', role: 'user' };
  const other = { id: 'u2', role: 'user' };
  const admin = { id: 'a1', role: 'admin' };
  let service; let validator; let mediator;

  beforeEach(() => {
    service = {
      list: jest.fn().mockResolvedValue({ rows: [], count: 0 }),
      unreadCount: jest.fn().mockResolvedValue(3),
      getNotification: jest.fn().mockResolvedValue({ id: 'n1', userId: 'u1' }),
      markRead: jest.fn().mockResolvedValue({ id: 'n1', userId: 'u1', readAt: new Date() }),
      markAllRead: jest.fn().mockResolvedValue(2),
      getPreferences: jest.fn().mockResolvedValue([]),
      updatePreferences: jest.fn().mockResolvedValue([]),
      registerDevice: jest.fn(),
      unregisterDevice: jest.fn(),
      sendToUsers: jest.fn().mockResolvedValue({ notifications: [{ id: 'n9' }], skippedUsers: [] }),
      getStats: jest.fn().mockResolvedValue({})
    };
    validator = { validate: jest.fn(async (data) => structuredClone(data ?? {})) };
    validator.validate.mockImplementation(async (data, schema) => (schema === 'notificationListQuery' ? { page: 1, limit: 20, unread: false, ...data } : structuredClone(data ?? {})));
    mediator = createNotificationMediator({ notificationService: service, validator });
  });

  it('requires an authenticated actor everywhere', async () => {
    await expect(mediator.listNotifications(null)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(mediator.getUnreadCount(null)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(mediator.markAllRead(null)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(mediator.markRead(null, { params: { notificationId: 'n1' } })).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('lists and counts only the actor\'s own notifications', async () => {
    await mediator.listNotifications(owner, { query: { unread: true } });
    expect(service.list).toHaveBeenCalledWith('u1', { page: 1, limit: 20, unread: true });
    await expect(mediator.getUnreadCount(owner)).resolves.toMatchObject({ data: { count: 3 } });
    expect(service.unreadCount).toHaveBeenCalledWith('u1');
    await mediator.markAllRead(other);
    expect(service.markAllRead).toHaveBeenCalledWith('u2');
  });

  it('markRead: owner allowed, other user forbidden (even admin: inbox is private)', async () => {
    await expect(mediator.markRead(owner, { params: { notificationId: 'n1' } })).resolves.toMatchObject({ success: true });
    await expect(mediator.markRead(other, { params: { notificationId: 'n1' } })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mediator.markRead(admin, { params: { notificationId: 'n1' } })).rejects.toBeInstanceOf(ForbiddenError);
    expect(service.markRead).toHaveBeenCalledTimes(1);
  });

  it('send and stats are admin only', async () => {
    const body = { userIds: ['x'], title: 't', body: 'b' };
    await expect(mediator.sendNotification(owner, { body })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mediator.getStats(owner)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mediator.sendNotification(admin, { body })).resolves.toMatchObject({ data: { notificationIds: ['n9'] } });
    expect(validator.validate).toHaveBeenCalledWith(body, 'notificationSend');
    await expect(mediator.getStats(admin)).resolves.toMatchObject({ success: true });
  });

  it('validates preference updates', async () => {
    await mediator.updatePreferences(owner, { body: { preferences: [{ channel: 'email', enabled: false }] } });
    expect(validator.validate).toHaveBeenCalledWith({ preferences: [{ channel: 'email', enabled: false }] }, 'notificationPreferencesUpdate');
    expect(service.updatePreferences).toHaveBeenCalledWith('u1', [{ channel: 'email', enabled: false }]);
  });
});
