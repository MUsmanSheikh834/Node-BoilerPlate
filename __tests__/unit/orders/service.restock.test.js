const { createOrderService } = require('../../../modules/orders/service');
const { createEventBus } = require('../../../core/events/events');
const { logger } = require('../../../core/logger/logger');

describe('OrderService stock restore on cancel / refund', () => {
  let svc;
  let orderRepo;
  let productRepo;
  let payment;
  let products;
  let transaction;

  const makeOrder = (status, paymentStatus, items) => ({
    id: 'o1',
    userId: 'u1',
    status,
    paymentStatus,
    paymentMethod: 'credit_card',
    metadata: {},
    items: items || [{ productId: 'p1', quantity: 2 }],
    canBeCancelled: () => ['pending', 'confirmed'].includes(status),
    canBeRefunded: () => paymentStatus === 'paid' && ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'].includes(status)
  });

  beforeEach(() => {
    products = { p1: { id: 'p1', active: true, stock: 3 } };
    orderRepo = { findById: jest.fn(), update: jest.fn().mockResolvedValue({ id: 'o1' }), updateOrderStatus: jest.fn().mockResolvedValue({ id: 'o1' }) };
    productRepo = {
      findById: jest.fn(async (id) => products[id] || null),
      update: jest.fn(async (id, data) => { products[id] = { ...products[id], ...data }; })
    };
    payment = { refund: jest.fn().mockResolvedValue({ success: true, refundId: 'r1' }) };
    transaction = jest.fn(async (cb) => cb({ afterCommit: () => {}, LOCK: { UPDATE: 'UPDATE' } }));
    svc = createOrderService({
      orderRepository: orderRepo,
      userRepository: {},
      productRepository: productRepo,
      paymentStrategy: payment,
      events: createEventBus(),
      transaction,
      publishToRabbit: jest.fn().mockResolvedValue(true),
      publishToKafka: jest.fn().mockResolvedValue(true)
    });
  });

  it('cancelling a pending order restores stock', async () => {
    orderRepo.findById.mockResolvedValue(makeOrder('pending', 'pending'));
    await svc.cancelOrder('o1', 'u1', 'x');
    expect(products.p1.stock).toBe(5);
  });

  it('cancelling a paid (refund branch) order restores stock', async () => {
    orderRepo.findById.mockResolvedValue(makeOrder('confirmed', 'paid'));
    await svc.cancelOrder('o1', 'u1', 'x');
    expect(products.p1.stock).toBe(5);
  });

  it('refund of a confirmed order restores stock', async () => {
    orderRepo.findById.mockResolvedValue(makeOrder('confirmed', 'paid'));
    await svc.processRefund('o1', 'x');
    expect(products.p1.stock).toBe(5);
  });

  it('refund of a shipped or delivered order does not restock', async () => {
    for (const status of ['shipped', 'delivered', 'returned']) {
      orderRepo.findById.mockResolvedValue(makeOrder(status, 'paid'));
      await svc.processRefund('o1', 'x');
    }
    expect(products.p1.stock).toBe(3);
  });

  it('never restocks twice (cancelled order refunded later)', async () => {
    orderRepo.findById.mockResolvedValue(makeOrder('pending', 'pending'));
    await svc.cancelOrder('o1', 'u1', 'x');
    expect(products.p1.stock).toBe(5);
    orderRepo.findById.mockResolvedValue(makeOrder('cancelled', 'paid'));
    await svc.processRefund('o1', 'x');
    expect(products.p1.stock).toBe(5);
  });

  it('leaves untracked products untouched', async () => {
    products.p1.stock = null;
    orderRepo.findById.mockResolvedValue(makeOrder('pending', 'pending'));
    await svc.cancelOrder('o1', 'u1', 'x');
    expect(productRepo.update).not.toHaveBeenCalled();
    expect(products.p1.stock).toBeNull();
  });

  it('skips a missing product with a warning and still cancels', async () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => {});
    delete products.p1;
    orderRepo.findById.mockResolvedValue(makeOrder('pending', 'pending'));
    await expect(svc.cancelOrder('o1', 'u1', 'x')).resolves.toBeDefined();
    expect(warn).toHaveBeenCalledWith({ productId: 'p1', orderId: 'o1' }, expect.any(String));
    warn.mockRestore();
  });

  it('does not restore stock when the transaction rolls back', async () => {
    const committed = { ...products.p1 };
    // Fake transaction with rollback: work done on a snapshot is discarded when the callback throws
    transaction.mockImplementation(async (cb) => {
      const snapshot = JSON.parse(JSON.stringify(products));
      try { return await cb({ afterCommit: () => {}, LOCK: { UPDATE: 'UPDATE' } }); } catch (e) { products = snapshot; throw e; }
    });
    orderRepo.findById.mockResolvedValue(makeOrder('pending', 'pending'));
    orderRepo.updateOrderStatus.mockRejectedValue(new Error('db down'));
    await expect(svc.cancelOrder('o1', 'u1', 'x')).rejects.toThrow('db down');
    // the restock really ran inside the transaction (with its handle), and was rolled back with it
    expect(productRepo.update).toHaveBeenCalledWith('p1', { stock: 5 }, expect.objectContaining({ transaction: expect.any(Object) }));
    expect(products.p1.stock).toBe(committed.stock);
  });

  it('refund failure does not restore stock', async () => {
    payment.refund.mockResolvedValue({ success: false, error: 'nope' });
    orderRepo.findById.mockResolvedValue(makeOrder('confirmed', 'paid'));
    await expect(svc.processRefund('o1', 'x')).rejects.toThrow('Refund failed');
    expect(products.p1.stock).toBe(3);
  });
});
