const { createEventBus } = require('../../../core/events/events');
const { subscribeOrderEvents, ORDER_EVENTS } = require('../../../modules/notifications/events');
const notificationsModule = require('../../../modules/notifications/module');

describe('notifications module: order.* event subscribers (phase 4a)', () => {
  const owner = { id: 'u1', email: 'a@b.c', firstName: 'Ann' };
  let bus, strategy, users, container;
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const base = { orderId: 'o1', orderNumber: 'N-1', userId: 'u1', total: 10 };

  beforeEach(() => {
    bus = createEventBus({ logger: { error: jest.fn() } });
    strategy = { execute: jest.fn().mockResolvedValue({ success: true }) };
    users = { findById: jest.fn().mockResolvedValue(owner) };
    container = { resolve: (name) => ({ notificationStrategy: strategy, userRepository: users })[name] };
    subscribeOrderEvents(bus, container);
  });

  const cases = [
    ['order.created', {}, 'order-confirmation', {}],
    ['order.paid', { transactionId: 't1' }, 'payment-confirmed', { transactionId: 't1' }],
    ['order.cancelled', { reason: 'nope' }, 'order-cancelled', { reason: 'nope' }],
    ['order.refunded', { reason: 'bad', refundId: 'r1' }, 'order-refunded', { reason: 'bad', refundId: 'r1' }],
    ['order.shipped', { trackingNumber: 'T', carrier: 'ups' }, 'order-shipped', { trackingNumber: 'T', carrier: 'ups' }],
    ['order.delivered', {}, 'order-delivered', {}]
  ];

  it.each(cases)('%s notifies the owner with type %s', async (event, extraPayload, type, extra) => {
    await bus.emit(event, { ...base, ...extraPayload });
    expect(users.findById).toHaveBeenCalledWith('u1');
    expect(strategy.execute).toHaveBeenCalledWith(type, {
      user: owner,
      order: { id: 'o1', orderNumber: 'N-1', userId: 'u1', total: 10 },
      ...extra
    });
  });

  it('maps exactly the six order events', () => {
    expect(Object.keys(ORDER_EVENTS).sort()).toEqual(cases.map((c) => c[0]).sort());
  });

  it('a failing owner lookup or send is isolated (never thrown to the publisher)', async () => {
    users.findById.mockRejectedValue(new Error('db'));
    await expect(bus.emit('order.cancelled', base)).resolves.toBeUndefined();
    users.findById.mockResolvedValue(owner);
    strategy.execute.mockRejectedValue(new Error('smtp down'));
    await expect(bus.emit('order.created', base)).resolves.toBeUndefined();
    await flush();
  });

  it('the manifest subscribe registers the handlers on the bus', async () => {
    const other = createEventBus({ logger: { error: jest.fn() } });
    notificationsModule.subscribe(other, container);
    await other.emit('order.delivered', base);
    expect(strategy.execute).toHaveBeenCalledWith('order-delivered', expect.objectContaining({ user: owner }));
  });
});
