const { format } = require('sequelize/lib/utils');
const { requireRole } = require('../../../hooks/auth.hook');
const userController = require('../controllers/user.controller')
const usersRoutes = async (fastify, options) => {
  // Get current user profile
  fastify.get('/', {
    schema: {
      description: 'Get current user profile',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      response: {

        200: {
          description: 'User profile',
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { $ref: 'getProfileResponse#' }
          }
        }
      }
    }
  }, userController.getUser);

  // Update current user profile
  fastify.patch('/', {
    schema: {
      description: 'Update current user profile',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: { $ref: 'userUpdate#' }
    },
    response: {
      200: {
        $ref: 'userUpdateResponse#'
      }
    }
  }, userController.updateUser);


  fastify.get('/messages', {
    schema: {
      description: 'Get current user messages',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          conversationId: { type: 'string', format: 'uuid' },
          type: { type: 'string' },
          status: { type: 'string' },
          unread: { type: 'string', enum: ['true', 'false'] },
          limit: { type: 'string' },
          offset: { type: 'string' }
        },
        required: [], // All fields are optional
        additionalProperties: false // Reject unknown query parameters
      },
      response: {
        200: { $ref: 'messagesResponse#' }
      }
    }
  }, userController.getMessages);

  fastify.post('/messages', {
    schema: {
      description: 'Create current user messages',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: { $ref: 'createUserMessage#' },
      response: {
        200: {
          $ref: 'createUserMessageResponse#'
        }

      }
    }
  }, userController.createMessage);

  fastify.get('/conversations', {
    schema: {
      description: 'Get current user conversations',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          conversationId: { type: 'string', format: 'uuid' }
        }
      },
      response: {
        200: {
          $ref: 'getUserConversationsResponse#'
        }
      }
    }
  }, userController.getConversations);

  fastify.post('/conversation', {
    schema: {
      description: 'Create current user conversation',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: {
        $ref: 'createUserConversation#'
      },
      response: {
        200: {
          $ref: 'createUserConversationResponse#'
        }
      }
    }
  }, userController.createConversation);

  fastify.post('/drafts', {
    schema: {
      description: 'Create current user draft',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: {
        $ref: 'createUserDrafts#'
      },
      response: {
        200: {
          $ref: 'createUserDraftsResponse#'
        }

      }
    }
  }, userController.createDraft);

  fastify.post('/saved', {
    schema: {
      description: 'Save message for current user',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          messageId: { type: 'string', format: 'uuid' },
          status: { type: 'string' },
        }
      },
      response: {
        200: {
          description: 'User Saved Message',
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            messages: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                status: { type: 'string' }
              }
            }
          }
        }
      }
    }
  }, userController.createSaved);

  fastify.get('/members', {
    schema: {
      description: 'Get current organization members',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          conversationId: { type: 'string', format: 'uuid' }
        }
      },
      response: {
        200: { $ref: 'getCurrOrgMembersResponse#' }
      }
    }
  }, userController.getMembers);

  // Change password
  fastify.post('/change-password', {
    schema: {
      description: 'Change user password',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: { $ref: 'passwordChange#' },

    }
  }, async (request, reply) => {
    const { userMediator } = fastify.container.resolve('userMediator');
    const result = await userMediator.changePassword(request);
    reply.send(result);
  });

  // Update preferences
  fastify.put('/preferences', {
    schema: {
      description: 'Update user preferences',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: { $ref: 'userPreferences#' }
    }
  }, async (request, reply) => {
    const { userMediator } = fastify.container.resolve('userMediator');
    const result = await userMediator.updateUserPreferences(request);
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
    const { userMediator } = fastify.container.resolve('userMediator');
    const result = await userMediator.verifyEmail(request);
    reply.send(result);
  });

  // Admin routes

  // List all users (admin only)
  // fastify.get('/', {
  //   preHandler: [requireRole('admin')],
  //   schema: {
  //     description: 'List all users',
  //     tags: ['users'],
  //     security: [{ bearerAuth: [] }],
  //     querystring: {
  //       type: 'object',
  //       properties: {
  //         page: { type: 'integer', minimum: 1, default: 1 },
  //         limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  //         status: { type: 'string', enum: ['active', 'inactive', 'suspended'] },
  //         role: { type: 'string', enum: ['user', 'admin', 'moderator'] },
  //         search: { type: 'string' }
  //       }
  //     }
  //   }
  // }, userController.listUsers);

  // Get user by ID (admin only)
  fastify.get('/:userId', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Get user by ID',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      // params: {
      //   type: 'object',
      //   required: ['conversationId'],
      //   properties: {
      //     conversationId: { type: 'string', format: 'uuid' }
      //   }
      // }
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

  // Get user statistics (admin only)
  fastify.get('/statistics/overview', {
    preHandler: [requireRole('admin')],
    schema: {
      description: 'Get user statistics',
      tags: ['users'],
      security: [{ bearerAuth: [] }]
    }
  }, async (request, reply) => {
    const { userMediator } = fastify.container.resolve('userMediator');
    const result = await userMediator.getUserStatistics(request);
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
        $ref: 'bulkCreateUser#'
      }
    }
  }, async (request, reply) => {
    const { userMediator } = fastify.container.resolve('userMediator');
    const result = await userMediator.bulkCreateUsers(request);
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
          status: { type: 'string' },
          role: { type: 'string' }
        }
      }
    }
  }, async (request, reply) => {
    const { userMediator } = fastify.container.resolve('userMediator');
    const result = await userMediator.exportUsers(request);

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