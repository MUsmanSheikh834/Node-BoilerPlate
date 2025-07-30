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
                    conversationId: { type: 'string', format: 'uuid' }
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

}

module.exports = serviceRoutes;