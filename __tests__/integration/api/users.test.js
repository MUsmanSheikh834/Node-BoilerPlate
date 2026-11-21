const { startTestApp, stopTestApp, uniqueUser, createUserAndLogin, PASSWORD } = require('../../helpers/app');

describe('Users / Auth API (integration)', () => {
  let ctx;
  let request;
  let user;
  let admin;

  beforeAll(async () => {
    // Setup test container
    // LEGACY (old code): Create test user and get auth token
    ctx = await startTestApp();
    request = ctx.request;
    user = await createUserAndLogin(ctx);
    admin = await createUserAndLogin(ctx, { role: 'admin' });
  });

  afterAll(async () => {
    await stopTestApp(ctx);
  });

  describe('POST /api/v1/auth/register', () => {
    it('registers a new user without leaking the password', async () => {
      const payload = uniqueUser();
      const res = await request.post('/api/v1/auth/register').send(payload).expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({ id: expect.any(String), email: payload.email });
      expect(res.body.data).not.toHaveProperty('password');
    });

    it('rejects an invalid email with 400', async () => {
      const res = await request.post('/api/v1/auth/register').send(uniqueUser({ email: 'invalid-email' })).expect(400);
      expect(res.body.statusCode).toBe(400);
    });

    it('rejects a weak password with 400', async () => {
      await request.post('/api/v1/auth/register').send(uniqueUser({ password: 'weak' })).expect(400);
    });

    it('rejects a duplicate email', async () => {
      const res = await request
        .post('/api/v1/auth/register')
        .send(uniqueUser({ email: user.payload.email }));
      expect([400, 409]).toContain(res.status);
    });

    it('does not let a caller choose their own role', async () => {
      const payload = uniqueUser({ role: 'admin' });
      const res = await request.post('/api/v1/auth/register').send(payload);
      if (res.status === 201) expect(res.body.data.role).not.toBe('admin');
      else expect(res.status).toBe(400);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('returns tokens for valid credentials', async () => {
      const res = await request
        .post('/api/v1/auth/login')
        .send({ email: user.payload.email, password: PASSWORD })
        .expect(200);

      expect(res.body.data).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: expect.any(String)
      });
    });

    it('returns 401 for a wrong password', async () => {
      await request.post('/api/v1/auth/login').send({ email: user.payload.email, password: 'Wrong@1234' }).expect(401);
    });

      // LEGACY (old code): Make multiple failed attempts
    it('returns 401 for an unknown user (same response as a wrong password)', async () => {
      await request.post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: PASSWORD }).expect(401);
    });
  });

      // LEGACY (old code): Check user is not locked yet
  describe('POST /api/v1/auth/refresh and logout', () => {
    it('exchanges a refresh token for new tokens', async () => {
      const res = await request.post('/api/v1/auth/refresh').send({ refreshToken: user.refreshToken }).expect(200);
      expect(res.body.success).toBe(true);
    });

    it('logs out with a valid token', async () => {
      const session = await createUserAndLogin(ctx);
      await request
        .post('/api/v1/auth/logout')
        .set(session.auth)
        .send({ refreshToken: session.refreshToken })
        .expect(200);
    });
  });

  describe('GET /api/v1/users/profile', () => {
    it('returns the current user profile', async () => {
      const res = await request.get('/api/v1/users/profile').set(user.auth).expect(200);
      expect(JSON.stringify(res.body)).toContain(user.payload.email);
    });

    it('returns 401 without a token', async () => {
      await request.get('/api/v1/users/profile').expect(401);
    });

    it('returns 401 for an invalid token', async () => {
      await request.get('/api/v1/users/profile').set('Authorization', 'Bearer not-a-token').expect(401);
    });
  });

  describe('admin-only routes', () => {
    it('forbids a regular user from listing users', async () => {
      await request.get('/api/v1/users').set(user.auth).expect(403);
    });

    it('lets an admin list users', async () => {
      const res = await request.get('/api/v1/users').set(admin.auth).expect(200);
      expect(res.body.success).toBe(true);
    });

    it('lets an admin fetch a user by id', async () => {
      const res = await request.get(`/api/v1/users/${user.id}`).set(admin.auth).expect(200);
      expect(JSON.stringify(res.body)).toContain(user.payload.email);
    });

    it('returns 400 for a malformed user id', async () => {
      await request.get('/api/v1/users/not-a-uuid').set(admin.auth).expect(400);
    });
  });

      // LEGACY (old code): Verify can login with new password
      // LEGACY (old code): Change back for other tests
  describe('soft-deleted users', () => {
    it('blocks re-registering a deleted email with a clear 409 and lets an admin restore the user', async () => {
      const gone = await createUserAndLogin(ctx);
      await request.delete(`/api/v1/users/${gone.id}`).set(admin.auth).expect(200);

      const retry = await request.post('/api/v1/auth/register').send(gone.payload).expect(409);
      expect(JSON.stringify(retry.body)).toContain('was deleted; contact support to restore it');
      // same username, different email
      const byUsername = await request.post('/api/v1/auth/register').send(uniqueUser({ username: gone.payload.username })).expect(409);
      expect(JSON.stringify(byUsername.body)).toContain('was deleted; contact support to restore it');

      await request.post(`/api/v1/users/${gone.id}/restore`).set(user.auth).expect(403);
      await request.post(`/api/v1/users/${gone.id}/restore`).set(admin.auth).expect(200);
      // restored: can log in again, and a second restore is a 404
      await request.post('/api/v1/auth/login').send({ email: gone.payload.email, password: gone.payload.password }).expect(200);
      await request.post(`/api/v1/users/${gone.id}/restore`).set(admin.auth).expect(404);
    });
  });

  describe('health and 404', () => {
    it('serves /health/live', async () => {
      const res = await request.get('/health/live').expect(200);
      expect(res.body.status).toBe('ok');
    });

    it('reports every dependency healthy on /health/ready', async () => {
      const res = await request.get('/health/ready').expect(200);
      expect(res.body.checks.database.status).toBe('healthy');
      expect(res.body.checks.cache.status).toBe('healthy');
      expect(res.body.checks.queue.status).toBe('healthy');
    });

    it('serves /metrics', async () => {
      await request.get('/metrics').expect(200);
    });
  });
});
// LEGACY (old code): Helper functions
  // LEGACY (old code): Setup test database, cache, etc.
  // LEGACY (old code): Return configured container
  // LEGACY (old code): Clean up test data
