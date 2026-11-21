const { createOrderMediator } = require('../../../src/mediators/order.mediator');
const { ForbiddenError, UnauthorizedError } = require('../../../src/utils/errors');

describe('OrderMediator authorization', () => {
  const owner = { id: 'u1', role: 'user' };
  const other = { id: 'u2', role: 'user' };
  const admin = { id: 'a1', role: 'admin' };
  const delivery = { id: 'd1', role: 'delivery' };
  const order = { id: 'o1', userId: 'u1', orderNumber: 'N1', metadata: {} };

  let orderService;
  let validator;
  let mediator;

  beforeEach(() => {
    orderService = {
      createOrder: jest.fn().mockResolvedValue(order),
      getOrderById: jest.fn().mockResolvedValue(order),
      getOrderByNumber: jest.fn().mockResolvedValue(order),
      getOrderTracking: jest.fn().mockResolvedValue(order),
      getUserOrders: jest.fn().mockResolvedValue({ rows: [order], count: 1 }),
      listOrders: jest.fn().mockResolvedValue([]),
      updateOrderStatus: jest.fn().mockResolvedValue(order),
      processPayment: jest.fn().mockResolvedValue({ success: true }),
      cancelOrder: jest.fn().mockResolvedValue(order),
      processRefund: jest.fn().mockResolvedValue({}),
      shipOrder: jest.fn().mockResolvedValue(order),
      markAsDelivered: jest.fn().mockResolvedValue(order),
      getOrderStatistics: jest.fn().mockResolvedValue({})
    };
    validator = { validate: jest.fn(async (data) => data) };
    mediator = createOrderMediator({ orderService, validator });
  });

  const params = { params: { orderId: 'o1' } };

  describe.each([
    ['getOrder', params, 'getOrderById'],
    ['cancelOrder', { ...params, body: { reason: 'x' } }, 'cancelOrder'],
    ['processPayment', { ...params, body: {} }, 'processPayment']
  ])('%s (owner or admin)', (method, input, serviceCall) => {
    it('allows the owner', async () => {
      await expect(mediator[method](owner, input)).resolves.toMatchObject({ success: true });
      expect(orderService[serviceCall]).toHaveBeenCalled();
    });
    it('allows an admin', async () => {
      await expect(mediator[method](admin, input)).resolves.toMatchObject({ success: true });
    });
    it('rejects another user', async () => {
      await expect(mediator[method](other, input)).rejects.toBeInstanceOf(ForbiddenError);
      if (serviceCall !== 'getOrderById') expect(orderService[serviceCall]).not.toHaveBeenCalled();
    });
    it('rejects anonymous callers', async () => {
      await expect(mediator[method](null, input)).rejects.toThrow();
    });
  });

  it('processPayment requires authentication', async () => {
    await expect(mediator.processPayment(null, { ...params, body: {} })).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('cancelOrder passes the actor id and reason to the service', async () => {
    await mediator.cancelOrder(admin, { ...params, body: { reason: 'dup' } });
    expect(orderService.cancelOrder).toHaveBeenCalledWith('o1', 'a1', 'dup');
  });

  describe('getOrderByNumber', () => {
    const input = { params: { orderNumber: 'N1' } };
    it('allows owner and admin, rejects others', async () => {
      await expect(mediator.getOrderByNumber(owner, input)).resolves.toMatchObject({ success: true });
      await expect(mediator.getOrderByNumber(admin, input)).resolves.toMatchObject({ success: true });
      await expect(mediator.getOrderByNumber(other, input)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(mediator.getOrderByNumber(null, input)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe('trackOrder', () => {
    const input = { params: { trackingNumber: 'T1' } };
    it('allows owner, admin and delivery, rejects others', async () => {
      for (const a of [owner, admin, delivery]) {
        await expect(mediator.trackOrder(a, input)).resolves.toMatchObject({ success: true });
      }
      await expect(mediator.trackOrder(other, input)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(mediator.trackOrder(null, input)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe('listOrders', () => {
    it('scopes non-admins to their own orders even when userId is supplied', async () => {
      await mediator.listOrders(owner, { query: { userId: 'u2' } });
      expect(orderService.getUserOrders).toHaveBeenCalledWith('u1', expect.any(Object));
    });
    it('lets an admin filter by userId, defaulting to self', async () => {
      await mediator.listOrders(admin, { query: { userId: 'u2' } });
      expect(orderService.getUserOrders).toHaveBeenLastCalledWith('u2', expect.any(Object));
      await mediator.listOrders(admin, {});
      expect(orderService.getUserOrders).toHaveBeenLastCalledWith('a1', expect.any(Object));
    });
    it('returns the pagination envelope', async () => {
      const res = await mediator.listOrders(owner, { query: { page: '2', limit: '10' } });
      expect(res.pagination).toEqual({ page: 2, limit: 10, total: 1, totalPages: 1 });
    });
  });

  describe.each([
    ['updateOrderStatus', { ...params, body: { status: 'confirmed', notes: 'n' } }, 'updateOrderStatus'],
    ['processRefund', { ...params, body: { reason: 'r' } }, 'processRefund'],
    ['shipOrder', { ...params, body: { trackingNumber: 't', carrier: 'c' } }, 'shipOrder'],
    ['getOrderStatistics', { query: {} }, 'getOrderStatistics'],
    ['exportOrders', { query: {} }, 'listOrders']
  ])('%s (admin only)', (method, input, serviceCall) => {
    it('allows an admin', async () => {
      await expect(mediator[method](admin, input)).resolves.toMatchObject({ success: true });
      expect(orderService[serviceCall]).toHaveBeenCalled();
    });
    it.each([['user', owner], ['delivery', delivery], ['anonymous', null]])('rejects %s', async (_n, actor) => {
      await expect(mediator[method](actor, input)).rejects.toBeInstanceOf(ForbiddenError);
      expect(orderService[serviceCall]).not.toHaveBeenCalled();
    });
  });

  it('updateOrderStatus splits status from metadata', async () => {
    await mediator.updateOrderStatus(admin, { ...params, body: { status: 'shipped', trackingNumber: 't', carrier: 'c' } });
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith('o1', 'shipped', { trackingNumber: 't', carrier: 'c' });
  });

  describe('markAsDelivered (admin or delivery)', () => {
    it('allows admin and delivery, rejects users', async () => {
      await expect(mediator.markAsDelivered(admin, params)).resolves.toMatchObject({ success: true });
      await expect(mediator.markAsDelivered(delivery, params)).resolves.toMatchObject({ success: true });
      await expect(mediator.markAsDelivered(owner, params)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe('createOrder', () => {
    it('creates for the actor and validates the body', async () => {
      await mediator.createOrder(owner, { body: { items: [] } });
      expect(validator.validate).toHaveBeenCalledWith({ items: [] }, 'orderCreate');
      expect(orderService.createOrder).toHaveBeenCalledWith('u1', { items: [] });
    });
    it('passes items without client name/price (resolved server-side) to the service', async () => {
      const items = [{ productId: 'p1', quantity: 2 }];
      await mediator.createOrder(owner, { body: { items } });
      expect(orderService.createOrder).toHaveBeenCalledWith('u1', { items });
    });
    it('requires authentication', async () => {
      await expect(mediator.createOrder(null, { body: {} })).rejects.toBeInstanceOf(UnauthorizedError);
    });
    it('strips client-set shipping/discount for non-admins', async () => {
      await mediator.createOrder(owner, { body: { items: [], shipping: 0, discount: 99 } });
      expect(orderService.createOrder).toHaveBeenCalledWith('u1', { items: [] });
    });
    it('lets admins set shipping/discount', async () => {
      await mediator.createOrder(admin, { body: { items: [], shipping: 5, discount: 2 } });
      expect(orderService.createOrder).toHaveBeenCalledWith('a1', { items: [], shipping: 5, discount: 2 });
    });
  });
});
