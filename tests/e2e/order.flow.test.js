const supertest = require('supertest');
const io = require('socket.io-client');
const { createApp } = require('../../src/app');
const { faker } = require('@faker-js/faker');

describe('E2E - Complete Order Flow', () => {
  let app;
  let request;
  let container;
  let testUser;
  let authToken;
  let socket;

  beforeAll(async () => {
    container = await setupTestEnvironment();
    app = await createApp(container);
    request = supertest(app.server);
    
    await app.listen({ port: 3001 });
  });

  afterAll(async () => {
    if (socket) socket.disconnect();
    await app.close();
    await cleanupTestEnvironment(container);
  });

  describe('Complete Order Journey', () => {
    it('should complete full order lifecycle', async () => {
      // Step 1: Register user
      console.log('Step 1: Registering user...');
      const userData = {
        email: faker.internet.email(),
        username: faker.internet.userName(),
        password: 'Test@1234',
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      const registerResponse = await request
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      testUser = registerResponse.body.data;
      expect(testUser.id).toBeDefined();

      // Step 2: Login
      console.log('Step 2: Logging in...');
      const loginResponse = await request
        .post('/api/v1/auth/login')
        .send({
          email: userData.email,
          password: userData.password
        })
        .expect(200);

      authToken = loginResponse.body.data.accessToken;
      expect(authToken).toBeDefined();

      // Step 3: Connect WebSocket for real-time updates
      console.log('Step 3: Connecting WebSocket...');
      socket = io('http://localhost:3001', {
        auth: { token: authToken }
      });

      await new Promise((resolve) => {
        socket.on('connect', resolve);
      });

      // Subscribe to order updates
      socket.emit('subscribe', { channel: 'orders' });

      // Step 4: Create order
      console.log('Step 4: Creating order...');
      const orderData = {
        items: [
          {
            productId: faker.string.uuid(),
            name: 'Premium Widget',
            price: 99.99,
            quantity: 2
          },
          {
            productId: faker.string.uuid(),
            name: 'Standard Gadget',
            price: 49.99,
            quantity: 1
          }
        ],
        shippingAddress: {
          fullName: `${userData.firstName} ${userData.lastName}`,
          street: faker.location.streetAddress(),
          city: faker.location.city(),
          state: faker.location.state(),
          country: 'United States',
          postalCode: faker.location.zipCode(),
          phone: '+1234567890'
        },
        paymentMethod: 'credit_card',
        notes: 'Please handle with care'
      };

      const orderResponse = await request
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${authToken}`)
        .send(orderData)
        .expect(201);

      const order = orderResponse.body.data;
      expect(order.orderNumber).toMatch(/^ORD-/);
      expect(order.status).toBe('pending');
      expect(order.total).toBe('274.97'); // (99.99*2 + 49.99) * 1.1 (tax)

      // Step 5: Track order via WebSocket
      console.log('Step 5: Tracking order...');
      socket.emit('order:track', { orderId: order.id });

      const orderStatus = await new Promise((resolve) => {
        socket.on('order:status', resolve);
      });

      expect(orderStatus.orderId).toBe(order.id);
      expect(orderStatus.status).toBe('pending');

      // Step 6: Process payment
      console.log('Step 6: Processing payment...');
      const paymentData = {
        paymentMethod: 'credit_card',
        cardNumber: '4111111111111111',
        cardholderName: `${userData.firstName} ${userData.lastName}`,
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123'
      };

      const paymentResponse = await request
        .post(`/api/v1/orders/${order.id}/payment`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(paymentData)
        .expect(200);

      expect(paymentResponse.body.data.success).toBe(true);
      expect(paymentResponse.body.data.transactionId).toBeDefined();

      // Wait for order status update via WebSocket
      const orderUpdate = await new Promise((resolve) => {
        socket.on('order:updated', resolve);
      });

      expect(orderUpdate.status).toBe('confirmed');

      // Step 7: Check order details
      console.log('Step 7: Checking order details...');
      const orderDetailsResponse = await request
        .get(`/api/v1/orders/${order.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const updatedOrder = orderDetailsResponse.body.data;
      expect(updatedOrder.status).toBe('confirmed');
      expect(updatedOrder.paymentStatus).toBe('paid');

      // Step 8: Admin ships the order
      console.log('Step 8: Shipping order (as admin)...');
      const adminUser = await createAdminUser(container);
      const adminToken = await getAdminToken(adminUser);

      const shipResponse = await request
        .post(`/api/v1/orders/${order.id}/ship`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          trackingNumber: 'TRACK123456789',
          carrier: 'FedEx'
        })
        .expect(200);

      expect(shipResponse.body.data.status).toBe('shipped');
      expect(shipResponse.body.data.trackingNumber).toBe('TRACK123456789');

      // Step 9: Track shipment publicly
      console.log('Step 9: Tracking shipment publicly...');
      const publicTrackingResponse = await request
        .get('/api/v1/orders/track/TRACK123456789')
        .expect(200);

      expect(publicTrackingResponse.body.data.trackingNumber).toBe('TRACK123456789');
      expect(publicTrackingResponse.body.data.status).toBe('In Transit');

      // Step 10: Mark as delivered
      console.log('Step 10: Marking as delivered...');
      const deliverResponse = await request
        .post(`/api/v1/orders/${order.id}/deliver`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(deliverResponse.body.data.status).toBe('delivered');

      // Step 11: Check final order state
      console.log('Step 11: Checking final order state...');
      const finalOrderResponse = await request
        .get(`/api/v1/orders/${order.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const finalOrder = finalOrderResponse.body.data;
      expect(finalOrder.status).toBe('delivered');
      expect(finalOrder.deliveredAt).toBeDefined();

      // Step 12: Check order history
      console.log('Step 12: Checking order history...');
      const ordersListResponse = await request
        .get('/api/v1/orders')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(ordersListResponse.body.data).toHaveLength(1);
      expect(ordersListResponse.body.data[0].id).toBe(order.id);

      console.log('✅ Order flow completed successfully!');
    });

    it('should handle order cancellation flow', async () => {
      // Create a new order
      const orderData = {
        items: [{
          productId: faker.string.uuid(),
          name: 'Test Product',
          price: 50.00,
          quantity: 1
        }],
        shippingAddress: {
          fullName: faker.person.fullName(),
          street: faker.location.streetAddress(),
          city: faker.location.city(),
          state: faker.location.state(),
          country: 'United States',
          postalCode: faker.location.zipCode(),
          phone: '+1234567890'
        },
        paymentMethod: 'paypal'
      };

      const orderResponse = await request
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${authToken}`)
        .send(orderData)
        .expect(201);

      const order = orderResponse.body.data;

      // Cancel the order
      const cancelResponse = await request
        .post(`/api/v1/orders/${order.id}/cancel`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ reason: 'Changed my mind' })
        .expect(200);

      expect(cancelResponse.body.data.status).toBe('cancelled');

      // Verify cannot cancel again
      await request
        .post(`/api/v1/orders/${order.id}/cancel`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ reason: 'Try again' })
        .expect(400);
    });

    it('should handle refund flow', async () => {
      // Create and pay for order
      const orderData = {
        items: [{
          productId: faker.string.uuid(),
          name: 'Refundable Product',
          price: 75.00,
          quantity: 1
        }],
        shippingAddress: {
          fullName: faker.person.fullName(),
          street: faker.location.streetAddress(),
          city: faker.location.city(),
          state: faker.location.state(),
          country: 'United States',
          postalCode: faker.location.zipCode(),
          phone: '+1234567890'
        },
        paymentMethod: 'stripe'
      };

      const orderResponse = await request
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${authToken}`)
        .send(orderData)
        .expect(201);

      const order = orderResponse.body.data;

      // Process payment
      await request
        .post(`/api/v1/orders/${order.id}/payment`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ stripeToken: 'tok_visa' })
        .expect(200);

      // Admin marks as delivered
      const adminToken = await getAdminToken(await createAdminUser(container));
      
      await request
        .put(`/api/v1/orders/${order.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'delivered' })
        .expect(200);

      // Process refund
      const refundResponse = await request
        .post(`/api/v1/orders/${order.id}/refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Product defective' })
        .expect(200);

      expect(refundResponse.body.data.success).toBe(true);
      expect(refundResponse.body.data.refundId).toBeDefined();

      // Verify order status
      const finalOrderResponse = await request
        .get(`/api/v1/orders/${order.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(finalOrderResponse.body.data.status).toBe('refunded');
      expect(finalOrderResponse.body.data.paymentStatus).toBe('refunded');
    });
  });
});

// Helper functions
async function setupTestEnvironment() {
  // Setup test database, cache, etc.
}

async function cleanupTestEnvironment(container) {
  // Cleanup test data
}

async function createAdminUser(container) {
  // Create admin user for testing
}

async function getAdminToken(adminUser) {
  // Get auth token for admin
}