const { createPaymentStrategy } = require('../../../modules/payments/strategy');
const shim = require('../../../src/strategies/payment.strategy');

describe('payments strategy', () => {
  const order = { id: 'o1', total: 10, metadata: { paymentId: 'tx1' } };
  const prev = process.env.PAYMENT_SIMULATION;
  afterEach(() => { process.env.PAYMENT_SIMULATION = prev; });

  it('LEGACY shim re-exports the module strategy', () => {
    expect(shim.createPaymentStrategy).toBe(createPaymentStrategy);
  });

  it('pays and refunds when simulation is on', async () => {
    process.env.PAYMENT_SIMULATION = 'true';
    const s = createPaymentStrategy();
    const paid = await s.execute('debit_card', { order, paymentData: {} });
    expect(paid.success).toBe(true);
    expect(paid.transactionId).toMatch(/^debit_card_/);
    const refund = await s.refund('debit_card', { order });
    expect(refund.success).toBe(true);
    expect(refund.amount).toBe(10);
  });

  it('returns 501 unless PAYMENT_SIMULATION is "true"', async () => {
    delete process.env.PAYMENT_SIMULATION;
    const s = createPaymentStrategy();
    await expect(s.execute('debit_card', { order, paymentData: {} })).rejects.toMatchObject({ statusCode: 501, code: 'NOT_IMPLEMENTED' });
    await expect(s.refund('debit_card', { order })).rejects.toMatchObject({ statusCode: 501 });
  });

  it('rejects unsupported methods', async () => {
    process.env.PAYMENT_SIMULATION = 'true';
    await expect(createPaymentStrategy().execute('bitcoin', { order })).rejects.toThrow(/Unsupported/);
  });
});
