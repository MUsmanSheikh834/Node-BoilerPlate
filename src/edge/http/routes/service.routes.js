const conversationController = require('../controllers/conversation.controller');

const serviceRoutes = async (fastify, options) => {
    fastify.get('/messages', {
        schema: {
            description: 'Get current user messages',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    type: { type: 'string', enum: ['drafts', 'saved', 'threads'] },
                    status: { type: 'string', enum: ['In Progress', 'Completed', 'Archived'] },
                    unread: { type: 'string', enum: ['true', 'false'] },
                    limit: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    offset: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    sortedBy: { type: 'string', pattern: '^([-]?[a-zA-Z]+,)*([-]?[a-zA-Z]+)?$' }
                },
                required: [], // All fields are optional
                additionalProperties: false // Reject unknown query parameters
            },
            response: {
                200: { $ref: 'messagesResponse#' }
            }
        }
    }, conversationController.getMessages);

    fastify.post('/messages', {
        schema: {
            description: 'Create current user messages',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: { $ref: 'createUserMessage#' },
            response: {
                200: {
                    $ref: 'createUserMessageResponse#'
                }

            }
        }
    }, conversationController.createMessage);

    fastify.delete('/message/:messageId', {
        schema: {
            description: 'Delete a message for current user',
            tags: ['service'],
            security: [{ bearerAuth: [] }],

            response: {
                200: {
                    description: 'User delete Message',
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
    }, conversationController.deleteMessage);

    fastify.get('/conversations', {
        schema: {
            description: 'Get current user conversations',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    type: { type: 'string', enum: ['dm', 'conclave', 'ideation'] },
                    limit: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    offset: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                }
            },
            response: {
                200: {
                    $ref: 'getUserConversationsResponse#'
                }
            }
        }
    }, conversationController.getConversations);

    fastify.post('/conversation', {
        schema: {
            description: 'Create current user conversation',
            tags: ['service'],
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
    }, conversationController.createConversation);

    fastify.post('/drafts', {
        schema: {
            description: 'Create current user draft',
            tags: ['service'],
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
    }, conversationController.createDraft);

    fastify.post('/saved', {
        schema: {
            description: 'Save message for current user',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                properties: {
                    messageId: { type: 'string', format: 'uuid' },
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
    }, conversationController.createSaved);

    fastify.patch('/saved', {
        schema: {
            description: 'Update status of saved message for current user',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                required: ['messageId', 'conversationId', 'status'],
                properties: {
                    messageId: { type: 'string', format: 'uuid' },
                    conversationId: { type: 'string', format: 'uuid' },
                    status: { type: 'string', enum: ['In Progress', 'Completed', 'Archived'] }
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
    }, conversationController.updateSaved);

    fastify.post('/toggle', {
        schema: {
            description: 'AI toggle',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                required: ['conversationId'],
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                }
            }
        }
    }, conversationController.toggle);

    fastify.put('/markRead', {
        schema: {
            description: 'Mark message as read',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                required: ['conversationId'],
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                }
            }
        }
    }, conversationController.markRead);

    fastify.post('/addMembers', {
        schema: {
            description: 'Add members to conversation',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                required: ['conversationId', 'members'],
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    members: {
                        type: 'array',
                        minItems: 1,
                        items: {
                            type: 'string', format: 'uuid'
                        }
                    }
                }
            }
        }
    }, conversationController.addMembers);

    // delete saved messages
    fastify.delete('/saved/:messageId', {
        schema: {
            description: 'Delete saved message for current user',
            tags: ['service'],
            security: [{ bearerAuth: [] }],

            response: {
                200: {
                    description: 'User unsaved Message',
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
    }, conversationController.deleteSaved);

    fastify.get('/members', {
        schema: {
            description: 'Get current organization members',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    limit: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    offset: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                }
            },
            response: {
                200: { $ref: 'getCurrOrgMembersResponse#' }
            }
        }
    }, conversationController.getMembers);

    fastify.get('/home', {
        schema: {
            description: 'Get home page',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    filter: { type: 'string', enum: ['threads', 'drafts', 'saved'], default: 'threads' },
                    limit: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    offset: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    status: { type: 'string', enum: ['In Progress', 'Completed', 'Archived'], default: 'In Progress' },
                    sortedBy: { type: 'string', pattern: '^([-]?[a-zA-Z]+,)*([-]?[a-zA-Z]+)?$' }
                }
            },
            // response: {
            //     200: { $ref: 'getCurrOrgMembersResponse#' }
            // }
        }
    }, conversationController.getHomePage);

    fastify.patch('/conversation', {
        schema: {
            description: 'Update conversation',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                required: ['conversationId'],
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    title: { type: 'string' },
                    description: { type: 'string' }
                }
            }
            // response: {
            //     200: { $ref: 'getCurrOrgMembersResponse#' }
            // }
        }
    }, conversationController.updateConversation);

    fastify.patch('/message/:messageId', {
        schema: {
            description: 'Update message',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: { $ref: 'updateUserMessage#' },
            params: {
                type: 'object',
                properties: {
                    messageId: { type: 'string', format: 'uuid' },

                }
            },
            // response: {
            //     200: { $ref: 'getCurrOrgMembersResponse#' }
            // }
        }
    }, conversationController.updateMessage);

    fastify.post('/emoji', {
        schema: {
            description: 'Add emoji',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                properties: {
                    symbol: { type: 'string' },
                    description: { type: 'string' },
                    keyWords: { type: 'string' },
                }
            },

            // response: {
            //     200: { $ref: 'getCurrOrgMembersResponse#' }
            // }
        }
    }, conversationController.createEmoji);

    fastify.get('/emoji', {
        schema: {
            description: 'Get emoji',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            // response: {
            //     200: { $ref: 'getCurrOrgMembersResponse#' }
            // }
        }
    }, conversationController.getEmojis);

    fastify.post('/associateMessage', {
        schema: {
            description: 'React on a message',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                properties: {
                    messageId: { type: 'string', format: 'uuid' },
                    conversationId: { type: 'string', format: 'uuid' },
                    userId: { type: 'string', format: 'uuid' },
                    emoji: { type: 'string', format: 'uuid' },
                }
            },
            response: {
                200: {
                    type: 'object',
                    properties: {
                        messageId: { type: 'string', format: 'uuid' },
                        userId: { type: 'string', format: 'uuid' },
                        emoji: { type: 'string', format: 'uuid' },
                        associationType: { type: 'string' },
                    }
                }
            }
        }
    }, conversationController.associateMessage);

}

module.exports = serviceRoutes;