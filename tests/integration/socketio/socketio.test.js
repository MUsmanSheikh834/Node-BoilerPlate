const io = require('socket.io-client');
const { createApp } = require('../../../src/app');
const { faker } = require('@faker-js/faker');

describe('Socket.io Integration Tests', () => {
  let app;
  let serverSocket;
  let clientSocket;
  let authToken;
  let testUser;
  let container;
  const socketUrl = 'http://localhost:3000';

  beforeAll(async () => {
    container = await setupTestContainer();
    app = await createApp(container);
    await app.listen({ port: 3000 });

    testUser = await createTestUser(container);
    authToken = await getAuthToken(testUser);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach((done) => {
    // Create client socket
    clientSocket = io(socketUrl, {
      auth: {
        token: authToken
      }
    });

    clientSocket.on('connect', done);
  });

  afterEach(() => {
    if (clientSocket.connected) {
      clientSocket.disconnect();
    }
  });

  describe('Authentication', () => {
    it('should connect with valid token', (done) => {
      const socket = io(socketUrl, {
        auth: {
          token: authToken
        }
      });

      socket.on('connect', () => {
        expect(socket.connected).toBe(true);
        socket.disconnect();
        done();
      });
    });

    it('should fail to connect with invalid token', (done) => {
      const socket = io(socketUrl, {
        auth: {
          token: 'invalid-token'
        }
      });

      socket.on('connect_error', (error) => {
        expect(error.message).toContain('Invalid token');
        done();
      });
    });

    it('should fail to connect without token', (done) => {
      const socket = io(socketUrl);

      socket.on('connect_error', (error) => {
        expect(error.message).toContain('Authentication required');
        done();
      });
    });
  });

  describe('Subscriptions', () => {
    it('should subscribe to channel', (done) => {
      clientSocket.emit('subscribe', {
        channel: 'orders',
        filters: {}
      });

      clientSocket.on('subscribed', (data) => {
        expect(data).toMatchObject({
          channel: 'orders',
          filters: {}
        });
        done();
      });
    });

    it('should reject invalid channel', (done) => {
      clientSocket.emit('subscribe', {
        channel: 'invalid-channel'
      });

      clientSocket.on('error', (error) => {
        expect(error.message).toContain('Invalid channel');
        done();
      });
    });

    it('should unsubscribe from channel', (done) => {
      clientSocket.emit('subscribe', {
        channel: 'notifications'
      });

      clientSocket.on('subscribed', () => {
        clientSocket.emit('unsubscribe', {
          channel: 'notifications'
        });
      });

      clientSocket.on('unsubscribed', (data) => {
        expect(data.channel).toBe('notifications');
        done();
      });
    });
  });

  describe('Order Tracking', () => {
    let testOrder;

    beforeEach(async () => {
      testOrder = await createTestOrder(container, testUser.id);
    });

    it('should track order status', (done) => {
      clientSocket.emit('order:track', {
        orderId: testOrder.id
      });

      clientSocket.on('order:status', (data) => {
        expect(data).toMatchObject({
          orderId: testOrder.id,
          status: expect.any(String),
          updatedAt: expect.any(String)
        });
        done();
      });
    });

    it('should receive order updates', (done) => {
      clientSocket.emit('order:track', {
        orderId: testOrder.id
      });

      clientSocket.on('order:status', async () => {
        // Simulate order update
        const { orderService } = container;
        await orderService.updateOrderStatus(testOrder.id, 'confirmed');
      });

      clientSocket.on('order:updated', (data) => {
        expect(data).toMatchObject({
          orderId: testOrder.id,
          status: 'confirmed'
        });
        done();
      });
    });

    it('should reject tracking unauthorized order', (done) => {
      const fakeOrderId = faker.string.uuid();

      clientSocket.emit('order:track', {
        orderId: fakeOrderId
      });

      clientSocket.on('error', (error) => {
        expect(error.message).toContain('not found or unauthorized');
        done();
      });
    });
  });

  describe('User Status', () => {
    it('should update user status', (done) => {
      clientSocket.emit('user:status', {
        status: 'away'
      });

      // Listen for broadcast (would need another client in real test)
      setTimeout(() => {
        // Verify status was updated in cache
        const { cache } = require('../../../src/config/cache.config');
        cache.get(`user:status:${testUser.id}`).then(status => {
          expect(status).toMatchObject({
            status: 'away',
            lastSeen: expect.any(Date)
          });
          done();
        });
      }, 100);
    });

    it('should reject invalid status', (done) => {
      clientSocket.emit('user:status', {
        status: 'invalid-status'
      });

      clientSocket.on('error', (error) => {
        expect(error.message).toContain('Invalid status');
        done();
      });
    });
  });

  describe('Chat Namespace', () => {
    let chatSocket;

    beforeEach((done) => {
      chatSocket = io(`${socketUrl}/chat`, {
        auth: {
          token: authToken
        }
      });

      chatSocket.on('connect', done);
    });

    afterEach(() => {
      if (chatSocket.connected) {
        chatSocket.disconnect();
      }
    });

    it('should send chat message', (done) => {
      const recipientId = faker.string.uuid();
      const message = 'Hello, this is a test message';

      chatSocket.emit('message:send', {
        recipientId,
        message,
        type: 'text'
      });

      chatSocket.on('message:sent', (data) => {
        expect(data).toMatchObject({
          messageId: expect.any(String)
        });
        done();
      });
    });

    it('should reject empty message', (done) => {
      chatSocket.emit('message:send', {
        recipientId: faker.string.uuid(),
        message: '',
        type: 'text'
      });

      chatSocket.on('error', (error) => {
        expect(error.message).toContain('cannot be empty');
        done();
      });
    });

    it('should handle typing indicators', (done) => {
      const recipientId = faker.string.uuid();

      chatSocket.emit('typing:start', { recipientId });

      setTimeout(() => {
        chatSocket.emit('typing:stop', { recipientId });
        done();
      }, 100);
    });
  });

  describe('Notification Namespace', () => {
    let notificationSocket;

    beforeEach((done) => {
      notificationSocket = io(`${socketUrl}/notifications`, {
        auth: {
          token: authToken
        }
      });

      notificationSocket.on('connect', done);
    });

    afterEach(() => {
      if (notificationSocket.connected) {
        notificationSocket.disconnect();
      }
    });

    it('should mark notification as read', (done) => {
      const notificationId = faker.string.uuid();

      notificationSocket.emit('notification:mark-read', {
        notificationId
      });

      notificationSocket.on('notification:marked-read', (data) => {
        expect(data.notificationId).toBe(notificationId);
        done();
      });
    });

    it('should mark all notifications as read', (done) => {
      notificationSocket.emit('notification:mark-all-read');

      notificationSocket.on('notification:all-marked-read', () => {
        done();
      });
    });
  });

  describe('Cross-Instance Communication', () => {
    it('should receive broadcasts from Redis pub/sub', (done) => {
      clientSocket.emit('subscribe', {
        channel: 'notifications'
      });

      clientSocket.on('subscribed', async () => {
        // Simulate Redis broadcast
        const { getRedisClient } = require('../../../src/config/cache.config');
        const publisher = getRedisClient();

        await publisher.publish('socket:broadcast', JSON.stringify({
          type: 'notification:new',
          userId: testUser.id,
          payload: {
            id: faker.string.uuid(),
            type: 'test',
            message: 'Test notification'
          }
        }));
      });

      const notificationSocket = io(`${socketUrl}/notifications`, {
        auth: { token: authToken }
      });

      notificationSocket.on('notification:new', (data) => {
        expect(data).toMatchObject({
          type: 'test',
          message: 'Test notification'
        });
        notificationSocket.disconnect();
        done();
      });
    });
  });

  describe('Public Tracking Namespace', () => {
    let trackingSocket;

    beforeEach((done) => {
      trackingSocket = io(`${socketUrl}/tracking`);
      trackingSocket.on('connect', done);
    });

    afterEach(() => {
      if (trackingSocket.connected) {
        trackingSocket.disconnect();
      }
    });

    it('should track order without authentication', (done) => {
      const trackingNumber = 'TRACK123456';

      trackingSocket.emit('track:order', {
        trackingNumber
      });

      trackingSocket.on('tracking:update', (data) => {
        expect(data).toMatchObject({
          trackingNumber,
          status: expect.any(String),
          events: expect.any(Array)
        });
        done();
      });
    });

    it('should handle invalid tracking number', (done) => {
      trackingSocket.emit('track:order', {
        trackingNumber: 'INVALID'
      });

      trackingSocket.on('error', (error) => {
        expect(error.message).toContain('Invalid tracking number');
        done();
      });
    });
  });
});

// Helper functions
async function setupTestContainer() {
  // Setup test environment
}

async function createTestUser(container) {
  // Create test user
}

async function getAuthToken(user) {
  // Get auth token
}

async function createTestOrder(container, userId) {
  const { orderService } = container;
  return orderService.createOrder(userId, {
    items: [{
      productId: faker.string.uuid(),
      name: faker.commerce.productName(),
      price: 29.99,
      quantity: 1
    }],
    shippingAddress: {
      fullName: faker.person.fullName(),
      street: faker.location.streetAddress(),
      city: faker.location.city(),
      state: faker.location.state(),
      country: faker.location.country(),
      postalCode: faker.location.zipCode(),
      phone: faker.phone.number()
    },
    paymentMethod: 'credit_card'
  });
}