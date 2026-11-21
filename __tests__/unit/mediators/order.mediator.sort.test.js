const { createOrderMediator } = require('../../../src/mediators/order.mediator');

describe('OrderMediator.listOrders sorting', () => {
  const actor = { id: 'u1', role: 'user' };
  let orderService;
  let mediator;

  beforeEach(() => {
    orderService = { getUserOrders: jest.fn().mockResolvedValue({ rows: [], count: 0 }) };
    mediator = createOrderMediator({ orderService, validator: {} });
  });

  const sortArgs = () => orderService.getUserOrders.mock.calls[0][1];

  it('passes a whitelisted sortBy and the order through', async () => {
    await mediator.listOrders(actor, { query: { sortBy: 'total', sortOrder: 'asc' } });
    expect(sortArgs()).toMatchObject({ sortBy: 'total', sortOrder: 'ASC' });
  });

  it('falls back to createdAt DESC for unknown columns or directions', async () => {
    await mediator.listOrders(actor, { query: { sortBy: 'password; DROP', sortOrder: 'sideways' } });
    expect(sortArgs()).toMatchObject({ sortBy: 'createdAt', sortOrder: 'DESC' });
  });
});
