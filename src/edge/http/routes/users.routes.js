const { requireRole } = require('../../../hooks/auth.hook');
const userController = require('../controllers/user.controller')
const usersRoutes = async (fastify, options) => {
  // Get current user profile
  fastify.get('/profile', {
    schema: {
      description: 'Get current user profile',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          $ref:'getProfileResponse'
        }
      }
    }
  }, userController.getUser);

  // Update current user profile
  fastify.put('/profile/:userId', {
    schema: {
      description: 'Update current user profile',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['userId'],
        properties: {
          userId: { type: 'string', format: 'uuid' }
        }
      },
      body: {
        $ref: 'userUpdate#'
      }
    }
  }, userController.updateUser);

  // Change password
  fastify.post('/change-password', {
    schema: {
      description: 'Change user password',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['currentPassword', 'newPassword'],
        properties: {
          currentPassword: { type: 'string' },
          newPassword: { type: 'string', minLength: 8 },
          confirmPassword: { type: 'string' }
        }
      }
    }
  }, async (request, reply) => {
    const userMediator = request.server.container.resolve('userMediator');
    const result = await userMediator.changePassword(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Update preferences
  fastify.put('/preferences', {
    schema: {
      description: 'Update user preferences',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['preferences'],
        properties: {
          preferences: {
            type: 'object',
            properties: {
              notifications: {
                type: 'object',
                properties: {
                  email: { type: 'boolean' },
                  sms: { type: 'boolean' },
                  push: { type: 'boolean' }
                }
              },
              language: { type: 'string' },
              timezone: { type: 'string' },
              theme: { type: 'string', enum: ['light', 'dark', 'auto'] }
            }
          }
        }
      }
    }
  }, async (request, reply) => {
    const userMediator = request.server.container.resolve('userMediator');
    const result = await userMediator.updateUserPreferences(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Verify email
  fastify.get('/verify-email', {
    schema: {
      description: 'Verify user email',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        required: ['token'],
        properties: {
          token: { type: 'string' }
        }
      }
    }
  }, async (request, reply) => {
    const userMediator = request.server.container.resolve('userMediator');
    const result = await userMediator.verifyEmail(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Admin routes

  // List all users (admin only)
  fastify.get('/', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'List all users',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          status: { type: 'string', enum: ['active', 'inactive', 'suspended'] },
          role: { type: 'string', enum: ['user', 'admin', 'moderator'] },
          search: { type: 'string' }
        }
      }
    }
  }, userController.listUsers);

  // Get user by ID (admin only)
  fastify.get('/:userId', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Get user by ID',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['userId'],
        properties: {
          userId: { type: 'string', format: 'uuid' }
        }
      }
    }
  }, userController.getUser);

  // Update user (admin only)
  fastify.put('/:userId', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Update user',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['userId'],
        properties: {
          userId: { type: 'string', format: 'uuid' }
        }
      },
      body: {
        $ref: 'userAdminUpdate#'
      }
    }
  }, userController.updateUser);

  // Delete user (admin only)
  fastify.delete('/:userId', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Delete user',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['userId'],
        properties: {
          userId: { type: 'string', format: 'uuid' }
        }
      }
    }
  }, userController.deleteUser);

  // Restore a soft-deleted user (admin only)
  fastify.post('/:userId/restore', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Restore a soft-deleted user (admin only)',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['userId'],
        properties: {
          userId: { type: 'string', format: 'uuid' }
        }
      }
    }
  }, userController.restoreUser);

  // Get user statistics (admin only)
  fastify.get('/statistics/overview', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Get user statistics',
      tags: ['users'],
      security: [{ bearerAuth: [] }]
    }
  }, async (request, reply) => {
    const userMediator = request.server.container.resolve('userMediator');
    const result = await userMediator.getUserStatistics(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.send(result);
  });

  // Bulk create users (admin only)
  fastify.post('/bulk', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Bulk create users',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['users'],
        properties: {
          users: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['email', 'username', 'password', 'firstName', 'lastName'],
              properties: {
                email: { type: 'string', format: 'email' },
                username: { type: 'string' },
                password: { type: 'string' },
                firstName: { type: 'string' },
                lastName: { type: 'string' },
                role: { type: 'string', enum: ['user', 'admin', 'moderator'] }
              }
            }
          }
        }
      }
    }
  }, async (request, reply) => {
    const userMediator = request.server.container.resolve('userMediator');
    const result = await userMediator.bulkCreateUsers(request.user ?? null, { params: request.params, query: request.query, body: request.body });
    reply.code(201).send(result);
  });

  // Export users (admin only)
  fastify.get('/export/data', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Export users data',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          format: { type: 'string', enum: ['json', 'csv'], default: 'json' },
          status: { type: 'string', enum: ['active', 'inactive', 'suspended'] },
          role: { type: 'string', enum: ['user', 'admin', 'moderator'] }
        }
      }
    }
  }, async (request, reply) => {
    const userMediator = request.server.container.resolve('userMediator');
    const result = await userMediator.exportUsers(request.user ?? null, { params: request.params, query: request.query, body: request.body });

    if (request.query.format === 'csv') {
      reply
        .header('Content-Type', 'text/csv')
        .header('Content-Disposition', 'attachment; filename="users.csv"')
        .send(result.data);
    } else {
      reply.send(result);
    }
  });
};

module.exports = usersRoutes;

// Optional discovery override (defaults: prefix /api/v1/users, tag users)
module.exports.meta = { tag: 'users', description: 'User operations' };
