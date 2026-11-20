const { startTestApp, stopTestApp, createUserAndLogin, validOrder } = require('../helpers/app');

describe('E2E - order lifecycle', () => {
  let ctx;
  let request;
  let user;
  let other;
  let admin;

  beforeAll(async () => {
    ctx = await startTestApp();
    request = ctx.request;
    user = await createUserAndLogin(ctx);
    other = await createUserAndLogin(ctx);
    admin = await createUserAndLogin(ctx, { role: 'admin' });
  });

  afterAll(async () => {
    await stopTestApp(ctx);
  });

      // Step 1: Register user
  const createOrder = async (session = user, overrides = {}) => {
    const res = await request.post('/api/v1/orders').set(session.auth).send(validOrder(overrides)).expect(201);
    return res.body.data;
  };

  const pay = (orderId, session = user) =>
    request.post(`/api/v1/orders/${orderId}/payment`).set(session.auth).send({ paymentMethod: 'cash' });

  const setStatus = (orderId, status) =>
    request.put(`/api/v1/orders/${orderId}/status`).set(admin.auth).send({ status });

      // Step 2: Login
  it('requires authentication to create an order', async () => {
    await request.post('/api/v1/orders').send(validOrder()).expect(401);
  });

  it('rejects an order without items', async () => {
    await request.post('/api/v1/orders').set(user.auth).send(validOrder({ items: [] })).expect(400);
  });

      // Step 3: Connect WebSocket for real-time updates
  it('completes create -> pay -> process -> ship -> deliver', async () => {
    const order = await createOrder();
    expect(order).toMatchObject({ id: expect.any(String), orderNumber: expect.any(String), status: 'pending' });

    // the owner can read it, and look it up by number
    const fetched = await request.get(`/api/v1/orders/${order.id}`).set(user.auth).expect(200);
    expect(fetched.body.data.id).toBe(order.id);
    await request.get(`/api/v1/orders/number/${order.orderNumber}`).set(user.auth).expect(200);

      // Subscribe to order updates
    // payment (PAYMENT_SIMULATION=true) confirms the order
    const paid = await pay(order.id).expect(200);
    expect(paid.body.success).toBe(true);
    const confirmed = await request.get(`/api/v1/orders/${order.id}`).set(user.auth).expect(200);
    expect(confirmed.body.data).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });

      // Step 4: Create order
    await setStatus(order.id, 'processing').expect(200);

    const shipped = await request
      .post(`/api/v1/orders/${order.id}/ship`)
      .set(admin.auth)
      .send({ trackingNumber: `TRK${Date.now()}`, carrier: 'DHL' })
      .expect(200);
    expect(shipped.body.success).toBe(true);

    await request.post(`/api/v1/orders/${order.id}/deliver`).set(admin.auth).expect(200);

      // Step 5: Track order via WebSocket
    const delivered = await request.get(`/api/v1/orders/${order.id}`).set(user.auth).expect(200);
    expect(delivered.body.data.status).toBe('delivered');
  });

  it('keeps orders private to their owner', async () => {
    const order = await createOrder();
    await request.get(`/api/v1/orders/${order.id}`).set(other.auth).expect(403);
    await pay(order.id, other).expect(403);
    await request.post(`/api/v1/orders/${order.id}/cancel`).set(other.auth).send({ reason: 'nope' }).expect(403);
  });

  it('forbids regular users from admin transitions', async () => {
    const order = await createOrder();
    await request.put(`/api/v1/orders/${order.id}/status`).set(user.auth).send({ status: 'confirmed' }).expect(403);
  });

      // Step 6: Process payment
  it('cancels a pending order', async () => {
    const order = await createOrder();
    const res = await request
      .post(`/api/v1/orders/${order.id}/cancel`)
      .set(user.auth)
      .send({ reason: 'changed my mind' })
      .expect(200);
    expect(res.body.success).toBe(true);

    const after = await request.get(`/api/v1/orders/${order.id}`).set(user.auth).expect(200);
    expect(after.body.data.status).toBe('cancelled');
  });

  it('refuses to cancel a shipped order and to pay twice', async () => {
    const order = await createOrder();
    await pay(order.id).expect(200);
    await pay(order.id).expect(409);

      // Wait for order status update via WebSocket
    await setStatus(order.id, 'processing').expect(200);
    await request
      .post(`/api/v1/orders/${order.id}/ship`)
      .set(admin.auth)
      .send({ trackingNumber: `TRK${Date.now()}`, carrier: 'UPS' })
      .expect(200);

    await request.post(`/api/v1/orders/${order.id}/cancel`).set(user.auth).send({ reason: 'too late' }).expect(409);
  });

      // Step 7: Check order details
  it('rejects invalid status transitions', async () => {
    const order = await createOrder();
    // pending -> shipped skips payment/processing; tracking data is sent so only the transition rule fails
    await request.put(`/api/v1/orders/${order.id}/status`).set(admin.auth)
      .send({ status: 'shipped', metadata: { trackingNumber: 'TRK123', carrier: 'UPS' } }).expect(409);
  });

  it('requires tracking data when setting status to shipped', async () => {
    const order = await createOrder();
    await setStatus(order.id, 'shipped').expect(400);
  });

      // Step 8: Admin ships the order
  it('refunds a paid order', async () => {
    const order = await createOrder();
    await pay(order.id).expect(200);

      // Step 9: Track shipment publicly
      // Step 10: Mark as delivered
      // Step 11: Check final order state
      // Step 12: Check order history
      // Create a new order
      // Cancel the order
      // Verify cannot cancel again
      // Create and pay for order
      // Process payment
      // Admin marks as delivered
      // Process refund
      // Verify order status
    const res = await request
      .post(`/api/v1/orders/${order.id}/refund`)
      .set(admin.auth)
      .send({ reason: 'customer request' })
      .expect(200);
    expect(res.body.success).toBe(true);
  });
});
// Helper functions
  // Setup test database, cache, etc.
  // Cleanup test data
  // Create admin user for testing
  // Get auth token for admin
