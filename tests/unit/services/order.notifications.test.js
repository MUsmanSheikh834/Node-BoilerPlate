const { createOrderService } = require('../../../src/services/order.service');

describe('OrderService post-commit notifications (payment, cancel, refund)', () => {
  const owner = { id: 'u1', email: 'a@b.c' };
  let calls;
  let repo, users, payment, notify, svc;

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
    const transaction = async (cb) => { const r = await cb({ LOCK: { UPDATE: 'U' } }); calls.push('commit'); return r; };
    svc = createOrderService({
      orderRepository: repo, userRepository: users, productRepository: {}, paymentStrategy: payment,
      notificationStrategy: notify, transaction,
      publishToRabbit: jest.fn().mockResolvedValue(true), publishToKafka: jest.fn().mockResolvedValue(true)
    });
    return order;
  };

  beforeEach(build);

  it('sends payment-confirmed to the owner after commit', async () => {
    await svc.processPayment('o1', { paymentMethod: 'credit_card' });
    expect(notify.execute).toHaveBeenCalledWith('payment-confirmed', expect.objectContaining({ user: owner, order: expect.objectContaining({ id: 'o1' }) }));
    expect(calls).toEqual(['commit', 'notify']);
  });

  it('does not send payment-confirmed when the payment fails', async () => {
    payment.execute.mockResolvedValue({ success: false, error: 'declined' });
    await expect(svc.processPayment('o1', {})).rejects.toThrow();
    expect(notify.execute).not.toHaveBeenCalled();
  });

  it('sends order-cancelled with the reason after commit', async () => {
    await svc.cancelOrder('o1', 'u1', 'changed my mind');
    expect(notify.execute).toHaveBeenCalledWith('order-cancelled', expect.objectContaining({ user: owner, reason: 'changed my mind' }));
    expect(calls).toEqual(['commit', 'notify']);
  });

  it('sends order-refunded after commit', async () => {
    repo.findById.mockResolvedValue({ id: 'o1', userId: 'u1', paymentMethod: 'credit_card', total: 10, metadata: {}, canBeRefunded: () => true });
    await svc.processRefund('o1', 'damaged');
    expect(notify.execute).toHaveBeenCalledWith('order-refunded', expect.objectContaining({ user: owner, reason: 'damaged', refundId: 'r1' }));
    expect(calls).toEqual(['commit', 'notify']);
  });

  it('a notification failure does not fail the request', async () => {
    notify.execute.mockRejectedValue(new Error('smtp down'));
    await expect(svc.cancelOrder('o1', 'u1', 'x')).resolves.toMatchObject({ status: 'cancelled' });
    await expect(svc.processPayment('o1', {})).resolves.toMatchObject({ success: true });
  });

  it('a failed owner lookup does not fail the request', async () => {
    users.findById.mockRejectedValue(new Error('db'));
    await expect(svc.cancelOrder('o1', 'u1', 'x')).resolves.toBeDefined();
  });
});
