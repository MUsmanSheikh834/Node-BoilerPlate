const { createOrderService } = require('../../../src/services/order.service');
const { createEventBus } = require('../../../core/events/events');
const { faker } = require('@faker-js/faker');

describe('OrderService', () => {
  let orderService;
  let mockOrderRepository;
  let mockUserRepository;
  let mockProductRepository;
  let mockPaymentStrategy;
  let mockNotificationStrategy;
  let mockEvents;
  let mockTransaction;
  let mockPublishToRabbit;
  let mockPublishToKafka;

  beforeEach(() => {
    // Mock repositories
    mockOrderRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByOrderNumber: jest.fn(),
      findUserOrders: jest.fn(),
      updateOrderStatus: jest.fn(),
      update: jest.fn()
    };

    mockUserRepository = {
      findById: jest.fn()
    };

    mockProductRepository = {
      findById: jest.fn(),
      update: jest.fn()
    };

    // Mock strategies
    mockPaymentStrategy = {
      execute: jest.fn(),
      refund: jest.fn()
    };

    mockNotificationStrategy = {
      execute: jest.fn()
    };

    // Mock transaction
    // Phase 4a: the fake transaction runs the afterCommit hooks (events.emitAfterCommit) once the callback succeeds
    mockTransaction = jest.fn(async (callback) => {
      const hooks = [];
      const result = await callback({ commit: jest.fn(), rollback: jest.fn(), afterCommit: (fn) => hooks.push(fn), LOCK: { UPDATE: 'UPDATE' } });
      hooks.forEach((fn) => fn());
      return result;
    });
    mockEvents = createEventBus();

    mockPublishToRabbit = jest.fn().mockResolvedValue(true);
    mockPublishToKafka = jest.fn().mockResolvedValue(true);

    // Create service instance
    // Create service instance (transaction and publishers injected through the factory)
    orderService = createOrderService({
      orderRepository: mockOrderRepository,
      userRepository: mockUserRepository,
      productRepository: mockProductRepository,
      paymentStrategy: mockPaymentStrategy,
      notificationStrategy: mockNotificationStrategy,
      events: mockEvents,
      transaction: mockTransaction,
      publishToRabbit: mockPublishToRabbit,
      publishToKafka: mockPublishToKafka
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createOrder', () => {
    it('should create order successfully', async () => {
      const userId = faker.string.uuid();
      const productId = faker.string.uuid();
      const orderData = {
        items: [
          {
            productId,
            name: faker.commerce.productName(),
            price: 29.99,
            quantity: 2
          }
        ],
        shippingAddress: {
          fullName: faker.person.fullName(),
          street: faker.location.streetAddress(),
          city: faker.location.city(),
          state: faker.location.state(),
          country: faker.location.country(),
          postalCode: faker.location.zipCode(),
          phone: faker.phone.number()
        },
        paymentMethod: 'credit_card',
        shipping: 5.00,
        discount: 0
      };

      const user = {
        id: userId,
        email: faker.internet.email(),
        firstName: faker.person.firstName()
      };

      const createdOrder = {
        id: faker.string.uuid(),
        orderNumber: `ORD-${Date.now()}`,
        userId,
        ...orderData,
        subtotal: 59.98,
        tax: 5.998,
        total: 70.978,
        status: 'pending',
        createdAt: new Date()
      };

      mockUserRepository.findById.mockResolvedValue(user);
      mockProductRepository.findById.mockResolvedValue({ id: productId, name: 'Widget', price: '29.99', active: true, stock: null });
      mockOrderRepository.create.mockResolvedValue(createdOrder);
      mockNotificationStrategy.execute.mockResolvedValue(true);

      const created = jest.fn();
      mockEvents.on('order.created', created);
      const result = await orderService.createOrder(userId, orderData);

      expect(result).toEqual(createdOrder);
      expect(mockUserRepository.findById).toHaveBeenCalledWith(userId);
      expect(mockOrderRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          items: [{ productId, name: 'Widget', price: 29.99, quantity: 2 }],
          subtotal: '59.98',
          tax: '6.00',
          total: '70.98'
        }),
        expect.any(Object)
      );
      // LEGACY (phase 4a: the service no longer calls the notification strategy; it emits order.created):
      // expect(mockNotificationStrategy.execute).toHaveBeenCalledWith('order-confirmation', { user, order: createdOrder });
      expect(mockNotificationStrategy.execute).not.toHaveBeenCalled();
      await new Promise((resolve) => setImmediate(resolve));
      expect(created).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: createdOrder.id, userId: createdOrder.userId, total: createdOrder.total }),
        'order.created'
      );
    });

    describe('server-side pricing', () => {
      const userId = 'user-1';
      const base = (items) => ({
        items,
        shippingAddress: { fullName: 'T' },
        paymentMethod: 'cash'
      });

      beforeEach(() => {
        mockUserRepository.findById.mockResolvedValue({ id: userId });
        mockOrderRepository.create.mockImplementation(async (data) => ({ id: 'o1', ...data }));
      });

      it('ignores the client price and name', async () => {
        mockProductRepository.findById.mockResolvedValue({ id: 'p1', name: 'Real', price: '10.00', active: true, stock: null });
        await orderService.createOrder(userId, base([{ productId: 'p1', name: 'Fake', price: 0.01, quantity: 3 }]));
        expect(mockOrderRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({ items: [{ productId: 'p1', name: 'Real', price: 10, quantity: 3 }], subtotal: '30.00' }),
          expect.any(Object)
        );
        expect(mockProductRepository.update).not.toHaveBeenCalled();
      });

      it('accepts items without name and price', async () => {
        mockProductRepository.findById.mockResolvedValue({ id: 'p1', name: 'Real', price: '10.00', active: true, stock: null });
        await expect(orderService.createOrder(userId, base([{ productId: 'p1', quantity: 1 }]))).resolves.toBeDefined();
      });

      it('rejects an unknown product naming its id', async () => {
        mockProductRepository.findById.mockResolvedValue(null);
        await expect(orderService.createOrder(userId, base([{ productId: 'ghost', quantity: 1 }])))
          .rejects.toMatchObject({ name: 'ValidationError', message: expect.stringContaining('ghost') });
        expect(mockOrderRepository.create).not.toHaveBeenCalled();
      });

      it('rejects an inactive product', async () => {
        mockProductRepository.findById.mockResolvedValue({ id: 'p2', name: 'Old', price: '5.00', active: false, stock: null });
        await expect(orderService.createOrder(userId, base([{ productId: 'p2', quantity: 1 }])))
          .rejects.toMatchObject({ message: expect.stringContaining('p2') });
      });

      it('decrements tracked stock in the same transaction', async () => {
        mockProductRepository.findById.mockResolvedValue({ id: 'p1', name: 'Real', price: '10.00', active: true, stock: 5 });
        await orderService.createOrder(userId, base([{ productId: 'p1', quantity: 2 }]));
        expect(mockProductRepository.update).toHaveBeenCalledWith(
          'p1', { stock: 3 }, expect.objectContaining({ transaction: expect.any(Object) })
        );
        expect(mockProductRepository.findById).toHaveBeenCalledWith(
          'p1', expect.objectContaining({ transaction: expect.any(Object), lock: 'UPDATE' })
        );
      });

      it('throws ConflictError when stock is insufficient', async () => {
        mockProductRepository.findById.mockResolvedValue({ id: 'p1', name: 'Real', price: '10.00', active: true, stock: 1 });
        await expect(orderService.createOrder(userId, base([{ productId: 'p1', quantity: 2 }])))
          .rejects.toMatchObject({ name: 'ConflictError' });
        expect(mockProductRepository.update).not.toHaveBeenCalled();
        expect(mockOrderRepository.create).not.toHaveBeenCalled();
      });
    });

    it('should throw error if user not found', async () => {
      const userId = faker.string.uuid();
      const orderData = {
        items: [{
          productId: faker.string.uuid(),
          name: faker.commerce.productName(),
          price: 29.99,
          quantity: 1
        }],
        shippingAddress: {
          fullName: faker.person.fullName(),
          street: faker.location.streetAddress(),
          city: faker.location.city(),
          state: faker.location.state(),
          country: faker.location.country(),
          postalCode: faker.location.zipCode(),
          phone: faker.phone.number()
        },
        paymentMethod: 'credit_card'
      };

      mockUserRepository.findById.mockResolvedValue(null);

      await expect(orderService.createOrder(userId, orderData)).rejects.toThrow('User not found');
      expect(mockOrderRepository.create).not.toHaveBeenCalled();
    });

    it('should validate order data', async () => {
      const userId = faker.string.uuid();
      const user = { id: userId };

      mockUserRepository.findById.mockResolvedValue(user);

      // Test empty items
      await expect(orderService.createOrder(userId, { items: [] }))
        .rejects.toThrow('Order must have at least one item');

      // Test missing shipping address
      await expect(orderService.createOrder(userId, { 
        items: [{ productId: '123', name: 'Test', price: 10, quantity: 1 }] 
      })).rejects.toThrow('Shipping address is required');

      // Test invalid item quantity
      await expect(orderService.createOrder(userId, {
        items: [{ productId: '123', name: 'Test', price: 10, quantity: 0 }],
        shippingAddress: { fullName: 'Test' },
        paymentMethod: 'credit_card'
      })).rejects.toThrow('Invalid quantity');
    });
  });

  describe('processPayment', () => {
    const user = { id: 'user-1', role: 'user' };

    it('should process payment successfully', async () => {
      const orderId = faker.string.uuid();
      const order = {
        id: orderId,
        userId: user.id,
        status: 'pending',
        total: 100.00,
        paymentMethod: 'credit_card',
        paymentStatus: 'pending',
        metadata: {}
      };

      const paymentData = {
        cardNumber: '4111111111111111',
        cardholderName: faker.person.fullName(),
        expiryMonth: 12,
        expiryYear: 2025,
        cvv: '123'
      };

      const paymentResult = {
        success: true,
        transactionId: `txn_${Date.now()}`
      };

      mockOrderRepository.findById.mockResolvedValue(order);
      mockPaymentStrategy.execute.mockResolvedValue(paymentResult);
      mockOrderRepository.update.mockResolvedValue({ ...order, paymentStatus: 'paid' });

      const result = await orderService.processPayment(orderId, paymentData);

      expect(result).toEqual(paymentResult);
      expect(mockPaymentStrategy.execute).toHaveBeenCalledWith(
        'credit_card',
        { order, paymentData }
      );
      expect(mockOrderRepository.update).toHaveBeenCalledWith(
        orderId,
        expect.objectContaining({
          paymentStatus: 'paid',
          status: 'confirmed'
        }),
        expect.objectContaining({ transaction: expect.anything() })
      );
    });

    it('should handle payment failure', async () => {
      const orderId = faker.string.uuid();
      const order = {
        id: orderId,
        userId: user.id,
        status: 'pending',
        total: 100.00,
        paymentMethod: 'credit_card',
        paymentStatus: 'pending',
        metadata: {}
      };

      const paymentResult = {
        success: false,
        error: 'Insufficient funds'
      };

      mockOrderRepository.findById.mockResolvedValue(order);
      mockPaymentStrategy.execute.mockResolvedValue(paymentResult);
      mockOrderRepository.update.mockResolvedValue({ ...order, paymentStatus: 'failed' });

      await expect(orderService.processPayment(orderId, {}))
        .rejects.toThrow('Payment failed: Insufficient funds');

      expect(mockOrderRepository.update).toHaveBeenCalledWith(
        orderId,
        expect.objectContaining({
          paymentStatus: 'failed'
        }),
        expect.objectContaining({ transaction: expect.anything() })
      );
    });

    it('should throw error if order already paid', async () => {
      const orderId = faker.string.uuid();
      const order = {
        id: orderId,
        userId: user.id,
        status: 'pending',
        paymentStatus: 'paid'
      };

      mockOrderRepository.findById.mockResolvedValue(order);

      await expect(orderService.processPayment(orderId, {}))
        .rejects.toThrow('Order already paid');
      
      expect(mockPaymentStrategy.execute).not.toHaveBeenCalled();
    });
  });

  describe('updateOrderStatus', () => {
    it('should update order status with valid transition', async () => {
      const orderId = faker.string.uuid();
      const order = {
        id: orderId,
        status: 'pending',
        canBeCancelled: () => true
      };

      const updatedOrder = {
        ...order,
        status: 'confirmed'
      };

      mockOrderRepository.findById.mockResolvedValue(order);
      mockOrderRepository.updateOrderStatus.mockResolvedValue(updatedOrder);

      const result = await orderService.updateOrderStatus(orderId, 'confirmed', { note: 'Payment received' });

      expect(result).toEqual(updatedOrder);
      expect(mockOrderRepository.updateOrderStatus).toHaveBeenCalledWith(
        orderId,
        'confirmed',
        { note: 'Payment received' },
        expect.objectContaining({ transaction: expect.anything() })
      );
    });

    it('should throw error for invalid status transition', async () => {
      const orderId = faker.string.uuid();
      const order = {
        id: orderId,
        status: 'delivered'
      };

      mockOrderRepository.findById.mockResolvedValue(order);

      await expect(orderService.updateOrderStatus(orderId, 'pending'))
        .rejects.toThrow('Invalid status transition from delivered to pending');
    });
  });

  describe('cancelOrder', () => {
    it('should cancel order successfully', async () => {
      const orderId = faker.string.uuid();
      const userId = faker.string.uuid();
      const order = {
        id: orderId,
        userId,
        status: 'pending',
        paymentStatus: 'pending',
        canBeCancelled: () => true,
        canBeRefunded: () => false
      };

      const cancelledOrder = {
        ...order,
        status: 'cancelled'
      };

      mockOrderRepository.findById.mockResolvedValue(order);
      mockOrderRepository.updateOrderStatus.mockResolvedValue(cancelledOrder);

      const result = await orderService.cancelOrder(orderId, userId, 'Changed my mind');

      expect(result).toEqual(cancelledOrder);
      expect(mockOrderRepository.updateOrderStatus).toHaveBeenCalledWith(
        orderId,
        'cancelled',
        expect.objectContaining({
          cancelledBy: userId,
          cancellationReason: 'Changed my mind'
        }),
        expect.objectContaining({ transaction: expect.anything() })
      );
    });

    it('should throw error if user not authorized', async () => {
      // The ownership rule moved from the service to the order mediator; exercise it through the real service
      const { createOrderMediator } = require('../../../src/mediators/order.mediator');
      const orderId = faker.string.uuid();
      const order = {
        id: orderId,
        userId: 'user123',
        status: 'pending',
        canBeCancelled: () => true
      };

      mockOrderRepository.findById.mockResolvedValue(order);
      const orderMediator = createOrderMediator({ orderService, validator: { validate: async (d) => d } });

      await expect(orderMediator.cancelOrder({ id: 'differentUser', role: 'user' }, { params: { orderId }, body: { reason: 'reason' } }))
        .rejects.toThrow('Unauthorized to cancel this order');
    });

    it('should process refund if order was paid', async () => {
      const orderId = faker.string.uuid();
      const userId = faker.string.uuid();
      const order = {
        id: orderId,
        userId,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: 'credit_card',
        total: 100.00,
        metadata: { paymentId: 'txn_123' },
        canBeCancelled: () => true,
        canBeRefunded: () => true
      };

      mockOrderRepository.findById.mockResolvedValue(order);
      mockPaymentStrategy.refund.mockResolvedValue({ success: true, refundId: 'ref_123' });
      mockOrderRepository.update.mockResolvedValue({ ...order, paymentStatus: 'refunded', status: 'cancelled' });

      await orderService.cancelOrder(orderId, userId, 'Product defect');

      // Refund and status change happen together in one transaction
      expect(mockPaymentStrategy.refund).toHaveBeenCalledWith(
        'credit_card',
        expect.objectContaining({ order })
      );
      expect(mockOrderRepository.update).toHaveBeenCalledWith(
        orderId,
        expect.objectContaining({ paymentStatus: 'refunded', status: 'cancelled' }),
        expect.objectContaining({ transaction: expect.anything() })
      );
      expect(mockOrderRepository.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('should throw error if order cannot be cancelled', async () => {
      const orderId = faker.string.uuid();
      const userId = faker.string.uuid();
      const order = {
        id: orderId,
        userId,
        status: 'delivered',
        canBeCancelled: () => false
      };

      mockOrderRepository.findById.mockResolvedValue(order);

      await expect(orderService.cancelOrder(orderId, userId, 'reason'))
        .rejects.toThrow('Order cannot be cancelled in current status');
    });
  });
});