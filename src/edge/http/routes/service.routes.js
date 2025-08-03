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
                    limit: { type: 'string' },
                    offset: { type: 'string' },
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

    fastify.get('/conversations', {
        schema: {
            description: 'Get current user conversations',
            tags: ['service'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    type: { type: 'string', enum: ['dm', 'conclave', 'ideation'] }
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
    }, conversationController.createSaved);

    // delete saved messages
    fastify.delete('/saved', {
        schema: {
            description: 'Delete saved message for current user',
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
                    conversationId: { type: 'string', format: 'uuid' }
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
                    type: { type: 'string', enum: ['threads', 'drafts', 'saved'], default: 'threads' },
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

}

module.exports = serviceRoutes;