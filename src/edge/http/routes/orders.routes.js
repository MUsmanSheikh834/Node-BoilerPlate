const { requireRole } = require('../../../hooks/auth.hook');
const orderController = require('../controllers/order.controller');

const ordersRoutes = async (fastify, options) => {
  // Create order
  fastify.post('/', {
    schema: {
      description: 'Create a new order',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['items', 'shippingAddress', 'paymentMethod'],
        properties: {
          items: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              // LEGACY: name/price used to be required; prices now come from the products catalog (client values are ignored)
              // required: ['productId', 'name', 'price', 'quantity'],
              required: ['productId', 'quantity'],
              properties: {
                productId: { type: 'string', format: 'uuid' },
                name: { type: 'string', description: 'LEGACY: ignored, taken from the product' },
                price: { type: 'number', minimum: 0, description: 'LEGACY: ignored, taken from the product' },
                quantity: { type: 'integer', minimum: 1 }
              }
            }
          },
          shippingAddress: {
            type: 'object',
            required: ['fullName', 'street', 'city', 'state', 'country', 'postalCode', 'phone'],
            properties: {
              fullName: { type: 'string' },
              street: { type: 'string' },
              city: { type: 'string' },
              state: { type: 'string' },
              country: { type: 'string' },
              postalCode: { type: 'string' },
              phone: { type: 'string' }
            }
          },
          billingAddress: {
            type: 'object',
            properties: {
              fullName: { type: 'string' },
              street: { type: 'string' },
              city: { type: 'string' },
              state: { type: 'string' },
              country: { type: 'string' },
              postalCode: { type: 'string' }
            }
          },
          paymentMethod: {
            type: 'string',
            enum: ['credit_card', 'debit_card', 'paypal', 'stripe', 'cash']
          },
          notes: { type: 'string', maxLength: 500 }
        }
      }
    }
  }, orderController.createOrder);

  // Get user's orders
  fastify.get('/', {
    schema: {
      description: 'Get user orders',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          userId: { type: 'string', format: 'uuid' },
          status: {
            type: 'string',
            enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded']
          }
        }
      }
    }
  },orderController.listOrders);

  // Get order by ID
  fastify.get('/:orderId', {
    schema: {
      description: 'Get order by ID',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderId'],
        properties: {
          orderId: { type: 'string', format: 'uuid' }
        }
      }
    }
  }, orderController.getOrder);

  // Get order by order number
  fastify.get('/number/:orderNumber', {
    schema: {
      description: 'Get order by order number',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderNumber'],
        properties: {
          orderNumber: { type: 'string' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.getOrderByNumber(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Process payment
  fastify.post('/:orderId/payment', {
    schema: {
      description: 'Process payment for order',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderId'],
        properties: {
          orderId: { type: 'string', format: 'uuid' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.processPayment(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Cancel order
  fastify.post('/:orderId/cancel', {
    schema: {
      description: 'Cancel order',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderId'],
        properties: {
          orderId: { type: 'string', format: 'uuid' }
        }
      },
      body: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: { type: 'string' }
        }
      }
    }
  }, orderController.cancelOrder);

  // Track order
  fastify.get('/track/:trackingNumber', {
    schema: {
      description: 'Track order by tracking number',
      tags: ['orders'],
      params: {
        type: 'object',
        required: ['trackingNumber'],
        properties: {
          trackingNumber: { type: 'string' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.trackOrder(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Admin routes

  // Update order status (admin only)
  fastify.put('/:orderId/status', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Update order status',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderId'],
        properties: {
          orderId: { type: 'string', format: 'uuid' }
        }
      },
      body: {
        type: 'object',
        required: ['status'],
        properties: {
          status: {
            type: 'string',
            enum: ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded']
          },
          metadata: { type: 'object' }
        }
      }
    }
  },orderController.updateOrder);

  // Ship order (admin only)
  fastify.post('/:orderId/ship', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Ship order',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderId'],
        properties: {
          orderId: { type: 'string', format: 'uuid' }
        }
      },
      body: {
        type: 'object',
        required: ['trackingNumber', 'carrier'],
        properties: {
          trackingNumber: { type: 'string' },
          carrier: { type: 'string' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.shipOrder(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Mark as delivered (admin/delivery only)
  fastify.post('/:orderId/deliver', {
    preHandler: [requireRole('admin', 'delivery')],
    schema: {
      description: 'Mark order as delivered',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderId'],
        properties: {
          orderId: { type: 'string', format: 'uuid' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.markAsDelivered(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Process refund (admin only)
  fastify.post('/:orderId/refund', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Process order refund',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['orderId'],
        properties: {
          orderId: { type: 'string', format: 'uuid' }
        }
      },
      body: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: { type: 'string' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.processRefund(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Get order statistics (admin only)
  fastify.get('/statistics/overview', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Get order statistics',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          startDate: { type: 'string', format: 'date' },
          endDate: { type: 'string', format: 'date' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.getOrderStatistics(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Export orders (admin only)
  fastify.get('/export/data', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Export orders data',
      tags: ['orders'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          format: { type: 'string', enum: ['json', 'csv'], default: 'json' },
          status: { type: 'string' },
          startDate: { type: 'string', format: 'date' },
          endDate: { type: 'string', format: 'date' }
        }
      }
    }
  }, async (request, reply) => {
    const orderMediator = request.server.container.resolve('orderMediator');
    const result = await orderMediator.exportOrders(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    
    if (request.query.format === 'csv') {
      reply
        .header('Content-Type', 'text/csv')
        .header('Content-Disposition', 'attachment; filename="orders.csv"')
        .send(result.data);
    } else {
      reply.send(result);
    }
  });
};

module.exports = ordersRoutes;

// Optional discovery override (defaults: prefix /api/v1/orders, tag orders)
module.exports.meta = { tag: 'orders', description: 'Order operations' };
