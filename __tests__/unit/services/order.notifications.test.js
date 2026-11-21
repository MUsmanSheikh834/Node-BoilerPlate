const { createOrderService } = require('../../../src/services/order.service');
const { createEventBus } = require('../../../core/events/events');

// Phase 4a: the service no longer calls the notification strategy; it emits order.* events through the bus after
// commit (the notifications module subscribes, see modules/notifications/events.js). The old direct-call
// assertions are kept below as LEGACY comments.
describe('OrderService post-commit order events (payment, cancel, refund, ship, deliver)', () => {
  const owner = { id: 'u1', email: 'a@b.c' };
  let calls;
  let repo, users, payment, notify, svc, bus, seen;

  const build = () => {
    calls = [];
    const order = (extra = {}) => ({
      id: 'o1', userId: 'u1', status: 'pending', paymentStatus: 'pending', paymentMethod: 'credit_card', total: 10, metadata: {},
      canBeCancelled: () => true, canBeRefunded: () => false, ...extra
    });
    repo = {
      findById: jest.fn().mockResolvedValue(order()),
      update: jest.fn().mockResolvedValue(order({ status: 'cancelled' })),
      updateOrderStatus: jest.fn().mockResolvedValue(order({ status: 'cancelled' }))
    };
    users = { findById: jest.fn().mockResolvedValue(owner) };
    payment = {
      execute: jest.fn().mockResolvedValue({ success: true, transactionId: 't1' }),
      refund: jest.fn().mockResolvedValue({ success: true, refundId: 'r1' })
    };
    notify = { execute: jest.fn(async () => { calls.push('notify'); }) };
    // fake transaction: afterCommit hooks run after the callback succeeds; nothing runs on a throw (rollback)
    const transaction = async (cb) => {
      const hooks = [];
      const r = await cb({ LOCK: { UPDATE: 'U' }, afterCommit: (fn) => hooks.push(fn) });
      calls.push('commit');
      hooks.forEach((fn) => fn());
      return r;
    };
    bus = createEventBus({ logger: { error: jest.fn() } });
    seen = [];
    ['order.created', 'order.paid', 'order.cancelled', 'order.refunded', 'order.shipped', 'order.delivered']
      .forEach((name) => bus.on(name, (payload) => { calls.push(name); seen.push({ name, payload }); }));
    svc = createOrderService({
      orderRepository: repo, userRepository: users, productRepository: {}, paymentStrategy: payment,
      notificationStrategy: notify, events: bus, transaction,
      publishToRabbit: jest.fn().mockResolvedValue(true), publishToKafka: jest.fn().mockResolvedValue(true)
    });
    return order;
  };

  let order;
  beforeEach(() => { order = build(); });

  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('emits order.paid with a plain payload only after commit', async () => {
    await svc.processPayment('o1', { paymentMethod: 'credit_card' });
    await flush();
    // LEGACY: expect(notify.execute).toHaveBeenCalledWith('payment-confirmed', expect.objectContaining({ user: owner, order: expect.objectContaining({ id: 'o1' }) }));
    expect(notify.execute).not.toHaveBeenCalled();
    expect(seen).toEqual([{ name: 'order.paid', payload: { orderId: 'o1', orderNumber: undefined, userId: 'u1', total: 10, transactionId: 't1' } }]);
    expect(calls).toEqual(['commit', 'order.paid']);
  });

  it('does not emit order.paid when the payment fails', async () => {
    payment.execute.mockResolvedValue({ success: false, error: 'declined' });
    await expect(svc.processPayment('o1', {})).rejects.toThrow();
    await flush();
    expect(notify.execute).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
  });

  it('emits order.cancelled with the reason after commit', async () => {
    await svc.cancelOrder('o1', 'u1', 'changed my mind');
    await flush();
    // LEGACY: expect(notify.execute).toHaveBeenCalledWith('order-cancelled', expect.objectContaining({ user: owner, reason: 'changed my mind' }));
    expect(seen).toEqual([{ name: 'order.cancelled', payload: expect.objectContaining({ orderId: 'o1', userId: 'u1', reason: 'changed my mind' }) }]);
    expect(calls).toEqual(['commit', 'order.cancelled']);
  });

  it('emits order.refunded after commit', async () => {
    repo.findById.mockResolvedValue({ id: 'o1', userId: 'u1', paymentMethod: 'credit_card', total: 10, metadata: {}, canBeRefunded: () => true });
    await svc.processRefund('o1', 'damaged');
    await flush();
    // LEGACY: expect(notify.execute).toHaveBeenCalledWith('order-refunded', expect.objectContaining({ user: owner, reason: 'damaged', refundId: 'r1' }));
    expect(seen).toEqual([{ name: 'order.refunded', payload: expect.objectContaining({ orderId: 'o1', userId: 'u1', reason: 'damaged', refundId: 'r1' }) }]);
    expect(calls).toEqual(['commit', 'order.refunded']);
  });

  it('emits order.shipped and order.delivered after commit', async () => {
    repo.findById.mockResolvedValue(order({ status: 'processing' }));
    repo.update.mockResolvedValue(order({ status: 'shipped' }));
    await svc.shipOrder('o1', 'TRK1', 'ups');
    repo.findById.mockResolvedValue(order({ status: 'shipped' }));
    repo.updateOrderStatus.mockResolvedValue(order({ status: 'delivered' }));
    await svc.markAsDelivered('o1');
    await flush();
    expect(seen.map((e) => e.name)).toEqual(['order.shipped', 'order.delivered']);
    expect(seen[0].payload).toEqual(expect.objectContaining({ orderId: 'o1', userId: 'u1', trackingNumber: 'TRK1', carrier: 'ups' }));
    expect(notify.execute).not.toHaveBeenCalled();
  });

  it('emits nothing when the transaction rolls back', async () => {
    repo.updateOrderStatus.mockRejectedValue(new Error('db'));
    await expect(svc.cancelOrder('o1', 'u1', 'x')).rejects.toThrow('db');
    await flush();
    expect(seen).toEqual([]);
  });

  it('a failing event subscriber does not fail the request', async () => {
    bus.on('order.cancelled', () => { throw new Error('smtp down'); });
    await expect(svc.cancelOrder('o1', 'u1', 'x')).resolves.toMatchObject({ status: 'cancelled' });
    await expect(svc.processPayment('o1', {})).resolves.toMatchObject({ success: true });
  });

  // LEGACY (phase 4a): 'a failed owner lookup does not fail the request' tested the removed notifyOwner helper;
  // the owner lookup now lives in the subscriber (see __tests__/unit/notifications/events.test.js).
});
