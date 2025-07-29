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
            data: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                email: { type: 'string' },
                name: { type: 'string' },
                displayName: { type: 'string' },
                avatarUrl: { type: 'string' },
                bio: { type: 'string' },
                organizationId: { type: 'string', format: 'uuid' },
                status: { type: 'string' },
                emailVerified: { type: 'boolean' },
                createdAt: { type: 'string' },
                updatedAt: { type: 'string' },
                deletedAt: { type: 'string' }
              }
            }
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
      body: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          displayName: { type: 'string' },
          bio: { type: 'string' },
          status: { type: 'string' },
          avatarUrl: { type: 'string' }
        }
      }
    }
  }, userController.updateUser);


  fastify.get('/messages', {
    schema: {
      description: 'Get current user messages',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          description: 'User profile',
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            messages: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  sentAt: { type: 'string', format: 'date' },
                  deletedAt: { type: 'string', format: 'date' },
                  editedAt: { type: 'string', format: 'date' },
                  readAt: { type: 'string', format: 'date' },
                  content: { type: 'string' },
                  status: { type: 'string' },
                  attachments: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string', format: 'uuid' },
                        messageId: { type: 'string', format: 'uuid' },
                        mediaCategory: { type: 'string' },
                        storageUri: { type: 'string', format: "uri" },
                        mimeType: { type: 'string' },
                        byteSize: { type: 'number' },
                        width: { type: 'number' },
                        height: { type: 'number' },
                        durationMs: { type: 'number' },
                        createdAt: { type: 'string', format: 'date' },

                      }
                    }
                  },

                }
              }
            }
          }
        }

      }
    }
  }, userController.getMessages);

  fastify.post('/messages', {
    schema: {
      description: 'Create current user messages',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          conversationId: { type: 'string', format: 'uuid' },
          senderId: { type: 'string', format: 'uuid' },
          receiverId: { type: 'string', format: 'uuid' },
          parentMessageId: { type: 'string', format: 'uuid' },
          rootMessageId: { type: 'string', format: 'uuid' },
          content: { type: 'string' },
          forwarded: { type: 'boolean' },
          attachments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                mediaCategory: { type: 'string' },
                storageUri: { type: 'string', format: "uri" },
                mimeType: { type: 'string' },
                byteSize: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                duration: { type: 'number' },
              }
            }
          }
        }
      },
      response: {
        200: {
          description: 'User Message',
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            messages: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                sentAt: { type: 'string', format: 'date' },
                deletedAt: { type: 'string', format: 'date' },
                editedAt: { type: 'string', format: 'date' },
                readAt: { type: 'string', format: 'date' },
                content: { type: 'string' },
                attachments: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', format: 'uuid' },
                      messageId: { type: 'string', format: 'uuid' },
                      mediaCategory: { type: 'string' },
                      storageUri: { type: 'string', format: "uri" },
                      mimeType: { type: 'string' },
                      byteSize: { type: 'number' },
                      width: { type: 'number' },
                      height: { type: 'number' },
                      durationMs: { type: 'number' },
                      createdAt: { type: 'string', format: 'date' },

                    }
                  }
                },

              }

            }
          }
        }

      }
    }
  }, userController.createMessage);

  fastify.get('/conversations', {
    schema: {
      description: 'Get current user conversations',
      tags: ['users'],
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            conversations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  type: { type: 'string' },
                  title: { type: 'string' },
                  createdBy: { type: 'string', format: 'uuid' },
                  createdAt: { type: 'string', format: 'date' },
                  lastMessageAt: { type: 'string', format: 'date' },
                  isClosed: { type: 'boolean' },
                  public: { type: 'boolean' },
                }
              }
            }
          }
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
        type: 'object',
        properties: {
          type: { type: 'string' },
          title: { type: 'string' },
          public: { type: 'boolean' },
          members: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' }
              }
            }
          }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            conversation: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                type: { type: 'string' },
                title: { type: 'string' },
                createdAt: { type: 'string', format: 'date' },
                lastMessageAt: { type: 'string', format: 'date' },
                isClosed: { type: 'boolean' },
                public: { type: 'boolean' },
              }
            }
          }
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
        type: 'object',
        properties: {
          conversationId: { type: 'string', format: 'uuid' },
          senderId: { type: 'string', format: 'uuid' },
          receiverId: { type: 'string', format: 'uuid' },
          parentMessageId: { type: 'string', format: 'uuid' },
          rootMessageId: { type: 'string', format: 'uuid' },
          content: { type: 'string' },
          forwarded: { type: 'boolean' },
          attachments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                mediaCategory: { type: 'string' },
                storageUri: { type: 'string', format: "uri" },
                mimeType: { type: 'string' },
                byteSize: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                duration: { type: 'number' },
              }
            }
          }
        }
      },
      response: {
        200: {
          description: 'User Drafts',
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            messages: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                messageId: { type: 'string', format: 'uuid' },
                sentAt: { type: 'string', format: 'date' },
                deletedAt: { type: 'string', format: 'date' },
                editedAt: { type: 'string', format: 'date' },
                readAt: { type: 'string', format: 'date' },
                content: { type: 'string' },
                attachments: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', format: 'uuid' },
                      messageId: { type: 'string', format: 'uuid' },
                      mediaCategory: { type: 'string' },
                      storageUri: { type: 'string', format: "uri" },
                      mimeType: { type: 'string' },
                      byteSize: { type: 'number' },
                      width: { type: 'number' },
                      height: { type: 'number' },
                      durationMs: { type: 'number' },
                      createdAt: { type: 'string', format: 'date' },

                    }
                  }
                },

              }

            }
          }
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
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            members: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  type: { type: 'string' },
                  displayName: { type: 'string' }
                }
              }
            }
          }
        }
      }
    }
  }, userController.getMembers);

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
          newPassword: { type: 'string', minLength: 8 }
        }
      }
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
      body: {
        type: 'object',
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
        type: 'object',
        required: ['users'],
        properties: {
          users: {
            type: 'array',
            items: {
              type: 'object',
              required: ['email', 'password', 'firstName', 'lastName'],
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