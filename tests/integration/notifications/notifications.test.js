const { startTestApp, stopTestApp, createUserAndLogin, validOrder, createProduct } = require('../../helpers/app');

const waitFor = async (fn, { timeout = 10000, interval = 200 } = {}) => {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
};

describe('Notifications API (integration)', () => {
  let ctx;
  let request;
  let user;
  let other;
  let admin;
  let models;

  const deliveriesOf = (notificationId) => models.NotificationDelivery.findAll({ where: { notificationId }, raw: true });
  const send = (body) => request.post('/api/v1/notifications/admin/send').set(admin.auth).send(body);

  beforeAll(async () => {
    ctx = await startTestApp();
    request = ctx.request;
    models = ctx.container.resolve('models');
    user = await createUserAndLogin(ctx);
    other = await createUserAndLogin(ctx);
    admin = await createUserAndLogin(ctx, { role: 'admin' });
  });

  afterAll(async () => {
    ctx.container.resolve('notificationService').stop();
    await stopTestApp(ctx);
  });

  it('requires authentication', async () => {
    await request.get('/api/v1/notifications').expect(401);
  });

  it('admin sends a notification; the user lists it, counts it unread and marks it read', async () => {
    const sent = await send({ userIds: [user.id], title: 'Hello', body: 'First message' }).expect(200);
    expect(sent.body.data.notificationIds).toHaveLength(1);
    const id = sent.body.data.notificationIds[0];

    const list = await request.get('/api/v1/notifications?unread=true').set(user.auth).expect(200);
    expect(list.body.data.map((n) => n.id)).toContain(id);
    expect(list.body.data.find((n) => n.id === id)).toMatchObject({ title: 'Hello', body: 'First message', readAt: null });
    expect(list.body.pagination).toMatchObject({ page: 1, total: 1 });

    const count = await request.get('/api/v1/notifications/unread-count').set(user.auth).expect(200);
    expect(count.body.data.count).toBe(1);

    // the in-app delivery is written inline
    const deliveries = await deliveriesOf(id);
    expect(deliveries.find((d) => d.channel === 'in_app')).toMatchObject({ status: 'sent' });

    const read = await request.patch(`/api/v1/notifications/${id}/read`).set(user.auth).expect(200);
    expect(read.body.data.readAt).toEqual(expect.any(String));

    const after = await request.get('/api/v1/notifications/unread-count').set(user.auth).expect(200);
    expect(after.body.data.count).toBe(0);
    const unread = await request.get('/api/v1/notifications?unread=true').set(user.auth).expect(200);
    expect(unread.body.data).toHaveLength(0);
  });

  it('is owner-only: another user cannot mark or see my notification; non-admins cannot send', async () => {
    const sent = await send({ userIds: [user.id], title: 'Private', body: 'Only for you' }).expect(200);
    const id = sent.body.data.notificationIds[0];

    await request.patch(`/api/v1/notifications/${id}/read`).set(other.auth).expect(403);
    const theirs = await request.get('/api/v1/notifications').set(other.auth).expect(200);
    expect(theirs.body.data.map((n) => n.id)).not.toContain(id);
    await request.post('/api/v1/notifications/admin/send').set(user.auth).send({ userIds: [user.id], title: 't', body: 'b' }).expect(403);
    await request.get('/api/v1/notifications/admin/stats').set(user.auth).expect(403);
  });

  it('mark-all-read clears the unread count', async () => {
    await send({ userIds: [other.id], title: 'A', body: 'a' }).expect(200);
    await send({ userIds: [other.id], title: 'B', body: 'b' }).expect(200);
    expect((await request.get('/api/v1/notifications/unread-count').set(other.auth)).body.data.count).toBe(2);
    await request.post('/api/v1/notifications/read-all').set(other.auth).expect(200);
    expect((await request.get('/api/v1/notifications/unread-count').set(other.auth)).body.data.count).toBe(0);
  });

  it('preferences disable a channel: the email delivery is skipped, the default still sends', async () => {
    const first = await send({ userIds: [user.id], title: 'Mail on', body: 'x', channels: ['email'] }).expect(200);
    const firstId = first.body.data.notificationIds[0];
    // email goes through RabbitMQ (or inline when it is down); the log provider sends it
    await waitFor(async () => (await deliveriesOf(firstId)).find((d) => d.channel === 'email' && d.status === 'sent'));

    const put = await request.put('/api/v1/notifications/preferences').set(user.auth)
      .send({ preferences: [{ channel: 'email', enabled: false }] }).expect(200);
    expect(put.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ type: '*', channel: 'email', enabled: false })]));
    const get = await request.get('/api/v1/notifications/preferences').set(user.auth).expect(200);
    expect(get.body.data).toHaveLength(1);

    const second = await send({ userIds: [user.id], title: 'Mail off', body: 'y', channels: ['email'] }).expect(200);
    const rows = await deliveriesOf(second.body.data.notificationIds[0]);
    expect(rows.find((d) => d.channel === 'email')).toMatchObject({ status: 'skipped', lastError: 'preference_off' });
    expect(rows.find((d) => d.channel === 'in_app')).toMatchObject({ status: 'sent' });
  });

  it('rejects invalid input', async () => {
    await request.put('/api/v1/notifications/preferences').set(user.auth).send({ preferences: [{ channel: 'carrier-pigeon', enabled: false }] }).expect(400);
    await send({ userIds: ['not-a-uuid'], title: 't', body: 'b' }).expect(400);
    await request.patch('/api/v1/notifications/not-a-uuid/read').set(user.auth).expect(400);
  });

  it('an order event creates a notification for the buyer (legacy strategy facade)', async () => {
    // Orders are priced from the products catalog, so order a real product
    const product = await createProduct(ctx, admin);
    await request.post('/api/v1/orders').set(user.auth).send(validOrder({}, product.id)).expect(201);
    const found = await waitFor(async () => {
      const res = await request.get('/api/v1/notifications?limit=100').set(user.auth).expect(200);
      return res.body.data.find((n) => n.type === 'order-confirmation');
    });
    expect(found.title).toBe('Order confirmed');
    expect(found.data).not.toHaveProperty('user');
  });

  it('an order cancel creates an order-cancelled notification for the buyer', async () => {
    const product = await createProduct(ctx, admin);
    const created = await request.post('/api/v1/orders').set(user.auth).send(validOrder({}, product.id)).expect(201);
    await request.post(`/api/v1/orders/${created.body.data.id}/cancel`).set(user.auth).send({ reason: 'changed my mind' }).expect(200);
    const found = await waitFor(async () => {
      const res = await request.get('/api/v1/notifications?limit=100').set(user.auth).expect(200);
      return res.body.data.find((n) => n.type === 'order-cancelled');
    });
    expect(found.title).toBe('Order cancelled');
  });

  it('admin stats return real delivery numbers', async () => {
    const res = await request.get('/api/v1/notifications/admin/stats').set(admin.auth).expect(200);
    expect(res.body.data.notifications).toBeGreaterThan(0);
    expect(res.body.data.deliveries.in_app.sent).toBeGreaterThan(0);
  });

  it('the legacy service API persists in-app notifications and reports real stats', async () => {
    const service = ctx.container.resolve('notificationService');
    const created = await service.sendInAppNotification(other.id, 'system-message', 'legacy hello', { title: 'Legacy' });
    expect(created).toMatchObject({ userId: other.id, title: 'Legacy', body: 'legacy hello' });
    const stats = await service.getNotificationStats(other.id, '7d');
    expect(stats.sent.inApp).toBeGreaterThan(0);
  });
});
