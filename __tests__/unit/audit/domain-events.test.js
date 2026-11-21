const { createOrderMediator } = require('../../../src/mediators/order.mediator');
const { createUserMediator } = require('../../../src/mediators/user.mediator');
const { createAuthMediator } = require('../../../src/mediators/auth.mediator');
const { createProductMediator } = require('../../../src/mediators/product.mediator');

const validator = { validate: jest.fn(async (d) => structuredClone(d)), isEmail: () => true };
const admin = { id: 'a1', role: 'admin' };
const owner = { id: 'u1', role: 'user' };
const lastEvent = (audit) => audit.record.mock.calls.at(-1)[0];
const actions = (audit) => audit.record.mock.calls.map(([e]) => e.action);

describe('domain audit events', () => {
  let audit;
  beforeEach(() => { audit = { record: jest.fn() }; });

  describe('orders', () => {
    let svc, m;
    const order = { id: 'o1', userId: 'u1', status: 'pending', paymentStatus: 'pending', total: 5 };
    beforeEach(() => {
      svc = {
        createOrder: jest.fn().mockResolvedValue(order),
        getOrderById: jest.fn().mockResolvedValue(order),
        updateOrderStatus: jest.fn().mockResolvedValue({ ...order, status: 'confirmed' }),
        processPayment: jest.fn().mockResolvedValue({ success: true, transactionId: 't1' }),
        cancelOrder: jest.fn().mockResolvedValue({ ...order, status: 'cancelled' }),
        processRefund: jest.fn().mockResolvedValue({ refundId: 'r1' }),
        shipOrder: jest.fn().mockResolvedValue({ ...order, status: 'shipped' }),
        markAsDelivered: jest.fn().mockResolvedValue({ ...order, status: 'delivered' })
      };
      m = createOrderMediator({ orderService: svc, validator, auditService: audit });
    });

    it('order.create', async () => {
      await m.createOrder(owner, { body: {} });
      expect(lastEvent(audit)).toMatchObject({ action: 'order.create', resourceType: 'order', resourceId: 'o1', actor: { id: 'u1' } });
    });
    it('order.cancel with reason, before/after', async () => {
      await m.cancelOrder(owner, { params: { orderId: 'o1' }, body: { reason: 'nope' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'order.cancel', resourceId: 'o1', before: { status: 'pending' }, after: { status: 'cancelled' }, metadata: { reason: 'nope' } });
    });
    it('order.status_change', async () => {
      await m.updateOrderStatus(admin, { params: { orderId: 'o1' }, body: { status: 'confirmed' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'order.status_change', before: { status: 'pending' }, after: { status: 'confirmed' } });
    });
    it('order.payment records no card data', async () => {
      await m.processPayment(owner, { params: { orderId: 'o1' }, body: { cardNumber: '4111111111111111', cvv: '123' } });
      const e = lastEvent(audit);
      expect(e).toMatchObject({ action: 'order.payment', after: { paymentStatus: 'paid' } });
      expect(JSON.stringify(e)).not.toMatch(/4111|cvv|123/);
    });
    it('order.refund, order.ship, order.deliver', async () => {
      await m.processRefund(admin, { params: { orderId: 'o1' }, body: { reason: 'dmg' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'order.refund', metadata: { reason: 'dmg' } });
      await m.shipOrder(admin, { params: { orderId: 'o1' }, body: { trackingNumber: 'T1', carrier: 'DHL' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'order.ship', metadata: { trackingNumber: 'T1', carrier: 'DHL' } });
      await m.markAsDelivered(admin, { params: { orderId: 'o1' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'order.deliver', after: { status: 'delivered' } });
    });
    it('records nothing when the action is denied or fails', async () => {
      await expect(m.processRefund(owner, { params: { orderId: 'o1' }, body: { reason: 'x' } })).rejects.toThrow();
      svc.cancelOrder.mockRejectedValue(new Error('boom'));
      await expect(m.cancelOrder(owner, { params: { orderId: 'o1' }, body: {} })).rejects.toThrow();
      expect(audit.record).not.toHaveBeenCalled();
    });
    it('works without an auditService', async () => {
      const bare = createOrderMediator({ orderService: svc, validator });
      await expect(bare.cancelOrder(owner, { params: { orderId: 'o1' }, body: {} })).resolves.toMatchObject({ success: true });
    });
  });

  describe('users', () => {
    let svc, m;
    beforeEach(() => {
      svc = {
        getUserById: jest.fn().mockResolvedValue({ id: 'u1', role: 'user', status: 'active' }),
        updateUser: jest.fn().mockResolvedValue({ id: 'u1', role: 'admin', status: 'suspended' }),
        deleteUser: jest.fn().mockResolvedValue(true),
        restoreUser: jest.fn().mockResolvedValue({ id: 'u1' }),
        changePassword: jest.fn().mockResolvedValue(true),
        bulkCreateUsers: jest.fn().mockResolvedValue([{}, {}, {}])
      };
      m = createUserMediator({ userService: svc, validator, auditService: audit });
    });
    it('user.update plus role and status changes', async () => {
      await m.updateUser(admin, { params: { userId: 'u1' }, body: { role: 'admin', status: 'suspended' } });
      expect(actions(audit)).toEqual(['user.update', 'user.role_change', 'user.status_change']);
      expect(audit.record.mock.calls[1][0]).toMatchObject({ resourceType: 'user', resourceId: 'u1', before: { role: 'user' }, after: { role: 'admin' } });
      expect(audit.record.mock.calls[2][0]).toMatchObject({ before: { status: 'active' }, after: { status: 'suspended' } });
    });
    it('delete, restore, bulk_create', async () => {
      await m.deleteUser(admin, { params: { userId: 'u1' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'user.delete', resourceId: 'u1' });
      await m.restoreUser(admin, { params: { userId: 'u1' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'user.restore', resourceId: 'u1' });
      await m.bulkCreateUsers(admin, { body: { users: [{}, {}, {}] } });
      expect(lastEvent(audit)).toMatchObject({ action: 'user.bulk_create', metadata: { count: 3 } });
    });
    it('user.password_change never carries password values', async () => {
      await m.changePassword(owner, { body: { currentPassword: 'OldSecret1!', newPassword: 'NewSecret1!' } });
      const e = lastEvent(audit);
      expect(e).toMatchObject({ action: 'user.password_change', resourceId: 'u1', metadata: { changed: true } });
      expect(JSON.stringify(e)).not.toMatch(/Secret/);
    });
  });

  describe('auth', () => {
    let svc, m;
    beforeEach(() => {
      svc = {
        login: jest.fn().mockResolvedValue({ user: { id: 'u1', email: 'a@b.c', role: 'user' }, refreshToken: 'r' }),
        logout: jest.fn().mockResolvedValue('ok'),
        resetPassword: jest.fn().mockResolvedValue('ok')
      };
      m = createAuthMediator({ authService: svc, validator, auditService: audit });
    });
    const jwt = { sign: async () => 'jwt' };
    it('auth.login success', async () => {
      await m.login(null, { body: { email: 'a@b.c', password: 'Pw123456!' } }, { jwt });
      expect(lastEvent(audit)).toMatchObject({ action: 'auth.login', actor: { id: 'u1', type: 'user' } });
      expect(JSON.stringify(lastEvent(audit))).not.toMatch(/Pw123456/);
    });
    it('auth.login_failed is a failure with email but no password, and rethrows', async () => {
      svc.login.mockRejectedValue(new Error('Invalid credentials'));
      await expect(m.login(null, { body: { email: 'a@b.c', password: 'Pw123456!' } }, { jwt })).rejects.toThrow('Invalid credentials');
      const e = lastEvent(audit);
      expect(e).toMatchObject({ action: 'auth.login_failed', outcome: 'failure', actor: { id: null, type: 'user' }, metadata: { email: 'a@b.c' } });
      expect(JSON.stringify(e)).not.toMatch(/Pw123456/);
    });
    it('auth.logout and auth.password_reset', async () => {
      await m.logout(owner, { body: { refreshToken: 'r' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'auth.logout', actor: { id: 'u1' } });
      await m.resetPassword(null, { body: { token: 'tok123', newPassword: 'NewSecret1!' } });
      const e = lastEvent(audit);
      expect(e).toMatchObject({ action: 'auth.password_reset', metadata: { changed: true } });
      expect(JSON.stringify(e)).not.toMatch(/tok123|NewSecret/);
    });
  });

  describe('products', () => {
    it('create, update (before/after), delete', async () => {
      const svc = {
        createProduct: jest.fn().mockResolvedValue({ id: 'p1', price: 5, active: true, stock: 3 }),
        getProductById: jest.fn().mockResolvedValue({ id: 'p1', price: 5, active: true, stock: 3 }),
        updateProduct: jest.fn().mockResolvedValue({ id: 'p1', price: 9, active: false, stock: 3 }),
        deleteProduct: jest.fn().mockResolvedValue(true)
      };
      const m = createProductMediator({ productService: svc, validator, auditService: audit });
      await m.createProduct(admin, { body: {} });
      expect(lastEvent(audit)).toMatchObject({ action: 'product.create', resourceType: 'product', resourceId: 'p1', after: { price: 5 } });
      await m.updateProduct(admin, { params: { productId: 'p1' }, body: { price: 9 } });
      expect(lastEvent(audit)).toMatchObject({ action: 'product.update', before: { price: 5, active: true }, after: { price: 9, active: false } });
      await m.deleteProduct(admin, { params: { productId: 'p1' } });
      expect(lastEvent(audit)).toMatchObject({ action: 'product.delete', resourceId: 'p1' });
    });
  });
});
