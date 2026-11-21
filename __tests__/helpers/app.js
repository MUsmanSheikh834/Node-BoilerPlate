// Boots the real app against the real infra (Postgres, Redis, RabbitMQ, Kafka) from docker-compose.test.yml.
const supertest = require('supertest');
const { faker } = require('@faker-js/faker');

const { createApp } = require('../../src/app');
const { initializeDatabase, getDatabase } = require('../../src/config/database.config');
const { initializeCache, getRedis } = require('../../src/config/cache.config');
const { initializeQueues, gracefulShutdown } = require('../../src/config/queue.config');
const { loadDependencies } = require('../../src/di');

const PASSWORD = 'Test@1234';

const startTestApp = async () => {
  await initializeDatabase();
  await initializeCache();
  await initializeQueues();

  const container = await loadDependencies(getDatabase('write'), getDatabase());
  const app = await createApp(container);
  await app.listen({ port: 0, host: '127.0.0.1' });

  return { app, container, request: supertest(app.server), port: app.server.address().port };
};

const stopTestApp = async ({ app }) => {
  // socket.io's close() also closes the http server
  await new Promise((resolve) => app.io.close(resolve));
  await app.close().catch((e) => { if (e?.code !== 'ERR_SERVER_NOT_RUNNING') throw e; });
  await gracefulShutdown();
  await getRedis()?.quit();
  await getDatabase('write')?.close();
  await getDatabase('read')?.close();
};

// Usernames must be alphanumeric (>= 3 chars), emails are lower-cased by the schema
const uniqueUser = (overrides = {}) => ({
  email: `${faker.string.alphanumeric(12).toLowerCase()}@example.com`,
  username: faker.string.alphanumeric(12),
  password: PASSWORD,
  firstName: faker.person.firstName(),
  lastName: faker.person.lastName(),
  ...overrides
});

// Registers a user through the API and logs in. `role: 'admin'` is set straight in the DB
// (the API deliberately refuses role escalation).
const createUserAndLogin = async ({ request, container }, { role } = {}) => {
  const payload = uniqueUser();
  const registered = await request.post('/api/v1/auth/register').send(payload).expect(201);
  const id = registered.body.data.id;

  if (role) {
    await container.resolve('models').User.update({ role }, { where: { id } });
  }

  const login = await request
    .post('/api/v1/auth/login')
    .send({ email: payload.email, password: payload.password })
    .expect(200);

  const { accessToken, refreshToken } = login.body.data;
  return { id, payload, accessToken, refreshToken, auth: { Authorization: `Bearer ${accessToken}` } };
};

// Creates a product through the API as an admin (catalog writes are admin-only)
const createProduct = async ({ request }, adminSession, overrides = {}) => {
  const res = await request
    .post('/api/v1/products')
    .set(adminSession.auth)
    .send({ name: 'Widget', sku: `SKU-${faker.string.alphanumeric(12)}`, price: 25.5, ...overrides })
    .expect(201);
  return res.body.data;
};

// Orders must reference real products: pass the productId of a product made with createProduct.
// The price/name sent here are legacy and ignored by the server (the catalog price is used).
const validOrder = (overrides = {}, productId = faker.string.uuid()) => ({
  items: [{ productId, quantity: 2 }],
  shippingAddress: {
    fullName: 'Test User',
    street: '1 Test Street',
    city: 'Testville',
    state: 'TS',
    country: 'US',
    postalCode: '12345',
    phone: '+15551234567'
  },
  paymentMethod: 'cash',
  ...overrides
});

module.exports = { startTestApp, stopTestApp, uniqueUser, createUserAndLogin, createProduct, validOrder, PASSWORD };
