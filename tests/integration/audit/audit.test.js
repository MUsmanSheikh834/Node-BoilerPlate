// Needs the test stack (npm run test:integration:up). The audit pipeline is async (buffer -> RabbitMQ -> consumer),
// so assertions poll the query API / table.
const { startTestApp, stopTestApp, createUserAndLogin, uniqueUser } = require('../../helpers/app');

const waitFor = async (fn, { timeout = 15000, interval = 250 } = {}) => {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, interval));
  }
};

describe('Audit log (integration)', () => {
  let ctx;
  let request;
  let user;
  let admin;

  const search = (query) => request.get('/api/v1/audit').set(admin.auth).query(query);
  const flush = () => ctx.container.resolve('auditService').flush();

  beforeAll(async () => {
    process.env.AUDIT_FLUSH_MS = '100';
    ctx = await startTestApp();
    request = ctx.request;
    user = await createUserAndLogin(ctx);
    admin = await createUserAndLogin(ctx, { role: 'admin' });
  });

  afterAll(async () => {
    await stopTestApp(ctx);
  });

  it('records a mutating request with the redacted body, route pattern and request id', async () => {
    const payload = uniqueUser({ password: 'Sup3r@Secret' });
    const res = await request.post('/api/v1/auth/register').set('x-request-id', 'audit-it-1').send(payload).expect(201);
    expect(res.headers['x-request-id']).toBe('audit-it-1');

    const event = await waitFor(async () => {
      await flush();
      const r = await search({ action: 'http.POST', resourceType: 'auth' });
      return r.body.data.find((e) => e.requestId === 'audit-it-1');
    });

    expect(event).toMatchObject({ action: 'http.POST', outcome: 'success', statusCode: 201, route: '/api/v1/auth/register', method: 'POST', requestId: 'audit-it-1' });
    expect(event.metadata.body.email).toBe(payload.email);
    expect(event.metadata.body.password).toBe('[REDACTED]');
    expect(JSON.stringify(event)).not.toContain('Sup3r@Secret');
    expect(event.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('records a PUT by an authenticated user with the actor and the resource id', async () => {
    await request.put(`/api/v1/users/${user.id}`).set(user.auth).send({ firstName: 'Changed' });

    const event = await waitFor(async () => {
      await flush();
      const r = await search({ actorId: user.id, action: 'http.PUT' });
      return r.body.data[0];
    });
    expect(event).toMatchObject({ actorId: user.id, actorRole: 'user', resourceType: 'users', resourceId: user.id, route: '/api/v1/users/:userId' });
  });

  it('records a 403 as a denied event', async () => {
    await request.get('/api/v1/audit').set(user.auth).set('x-request-id', 'audit-it-denied').expect(403);

    const event = await waitFor(async () => {
      await flush();
      const r = await search({ outcome: 'denied', actorId: user.id });
      return r.body.data.find((e) => e.requestId === 'audit-it-denied');
    });
    expect(event).toMatchObject({ outcome: 'denied', statusCode: 403, route: '/api/v1/audit' });
  });

  it('records domain events via auditService.record and serves the resource history and event lookup', async () => {
    const audit = ctx.container.resolve('auditService');
    const resourceId = `order-${Date.now()}`;
    audit.record({ actor: { id: admin.id, role: 'admin' }, action: 'order.cancel', resourceType: 'order', resourceId, before: { status: 'pending' }, after: { status: 'cancelled' } });
    audit.record({ actor: { id: admin.id, role: 'admin' }, action: 'order.refund', resourceType: 'order', resourceId, metadata: { amount: 5, token: 'x' } });
    await flush();

    const history = await waitFor(async () => {
      const r = await request.get(`/api/v1/audit/resources/order/${resourceId}`).set(admin.auth).expect(200);
      return r.body.data.length === 2 ? r.body : null;
    });
    expect(history.data.map((e) => e.action).sort()).toEqual(['order.cancel', 'order.refund']);
    const cancel = history.data.find((e) => e.action === 'order.cancel');
    expect(cancel.changes).toEqual({ status: { from: 'pending', to: 'cancelled' } });

    const one = await request.get(`/api/v1/audit/${cancel.id}`).set(admin.auth).expect(200);
    expect(one.body.data.id).toBe(cancel.id);
  });

  it('an order cancel produces an order.cancel domain event with the reason', async () => {
    const { validOrder, createProduct } = require('../../helpers/app');
    const product = await createProduct(ctx, admin);
    const created = await request.post('/api/v1/orders').set(user.auth).send(validOrder({}, product.id)).expect(201);
    const orderId = created.body.data.id;
    await request.post(`/api/v1/orders/${orderId}/cancel`).set(user.auth).send({ reason: 'changed my mind' }).expect(200);
    await flush();
    const event = await waitFor(async () => {
      const r = await request.get(`/api/v1/audit/resources/order/${orderId}`).set(admin.auth).expect(200);
      return r.body.data.find((e) => e.action === 'order.cancel');
    });
    expect(event.actorId).toBe(user.id);
    expect(event.metadata).toMatchObject({ reason: 'changed my mind' });
  });

  it('exports CSV and verifies the hash chain (admin only)', async () => {
    const csv = await request.get('/api/v1/audit/export').set(admin.auth).expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.split('\n')[0]).toContain('occurredAt');

    const verify = await request.get('/api/v1/audit/verify').set(admin.auth).expect(200);
    expect(verify.body.data).toMatchObject({ valid: true });
    await request.get('/api/v1/audit/verify').set(user.auth).expect(403);
  });

  it('gives non-admins 403 and anonymous callers 401', async () => {
    await request.get('/api/v1/audit').set(user.auth).expect(403);
    await request.get('/api/v1/audit/export').set(user.auth).expect(403);
    await request.get('/api/v1/audit').expect(401);
  });

  it('does not audit health or metrics', async () => {
    await request.get('/health').set('x-request-id', 'audit-it-health');
    await request.get('/metrics').set('x-request-id', 'audit-it-metrics');
    await flush();
    await new Promise((r) => setTimeout(r, 1000));
    const r = await search({ limit: 200 });
    expect(r.body.data.some((e) => ['audit-it-health', 'audit-it-metrics'].includes(e.requestId))).toBe(false);
  });
});
