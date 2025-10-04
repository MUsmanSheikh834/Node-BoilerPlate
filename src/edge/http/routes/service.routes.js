const conversationController = require('../controllers/conversation.controller');

const serviceRoutes = async (fastify, options) => {
    fastify.get('/messages', {
        schema: {
            description: 'Get current user messages',
            tags: ['service:message'],
            security: [{ bearerAuth: [] }],
            querystring: {
                $ref: 'messageQueryParam'
            },
            response: {
                200: { $ref: 'messagesResponse#' }
            }
        }
    }, conversationController.getMessages);

    fastify.post('/messages', {
        schema: {
            description: 'Create current user messages',
            tags: ['service:message'],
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
            tags: ['service:message'],
            security: [{ bearerAuth: [] }],

            response: {
                200: {
                    $ref: 'deleteMessageResponse#'
                }
            }
        }
    }, conversationController.deleteMessage);

    fastify.put('/message/:messageId', {
        schema: {
            description: 'Update message',
            tags: ['service:message'],
            security: [{ bearerAuth: [] }],
            body: { $ref: 'updateUserMessage#' },
            params: {
                type: 'object',
                properties: {
                    messageId: { type: 'string', format: 'uuid' },

                }
            },
            response: {
                200: { $ref: 'updateUserMessageResponse#' }
            }
        }
    }, conversationController.updateMessage);

    fastify.post('/forwardMessage', {
        schema: {
            description: 'Forward a message',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'forwardMessage#'
            },

            response: {
                200: {
                    $ref: 'forwardMessageResponse#'
                }
            }
        }
    }, conversationController.forwardMessage);

    fastify.put('/markRead', {
        schema: {
            description: 'Mark message as read',
            tags: ['service:messageManagement'],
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

    fastify.get('/messageMeta', {
        schema: {
            description: 'Get the meta details of the message',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                required: ['messageId'],
                properties: {
                    messageId: { type: 'string', format: 'uuid' }
                }
            },
            response: {
                200: {
                    $ref: 'messageMetaResponse#'
                }
            }
        }
    }, conversationController.getMessageMeta);

    fastify.post('/drafts', {
        schema: {
            description: 'Create current user draft',
            tags: ['service:messageManagement'],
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

    fastify.put('/drafts', {
        schema: {
            description: "Update current user's coversation draft",
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'updateUserDrafts#'
            },
            // response: {
            //     200: {
            //         $ref: 'createUserDraftsResponse#'
            //     }

            // }
        }
    }, conversationController.updateDraft);

    fastify.post('/deleteDraft', {
        schema: {
            description: "Delete single or multiple drafts",
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'deleteUserDrafts#'
            },
            // response: {
            //     200: {
            //         $ref: 'createUserDraftsResponse#'
            //     }

            // }
        }
    }, conversationController.deleteDraft);

    fastify.delete('/drafts-all', {
        schema: {
            description: "Delete all drafts of the user",
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }]
            // response: {
            //     200: {
            //         $ref: 'createUserDraftsResponse#'
            //     }

            // }
        }
    }, conversationController.deleteDraft);


    fastify.delete('/pinMessage/:messageId', {
        schema: {
            description: "Unpin a message in a conversation",
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            // response: {
            //     200: {
            //         $ref: 'pinMessageResponse#'
            //     }
            // }
        }
    }, conversationController.unPinMessage);

    fastify.post('/pinMessage', {
        schema: {
            description: "Pin a message in a conversation",
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'pinMessage#'
            },
            response: {
                200: {
                    $ref: 'pinMessageResponse#'
                }
            }
        }
    }, conversationController.pinMessage);

    fastify.post('/saved', {
        schema: {
            description: 'Save message for current user',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'createSaved#'
            },
            response: {
                200: {
                    $ref: 'createSavedResponse#'
                }
            }
        }
    }, conversationController.createSaved);

    fastify.put('/saved', {
        schema: {
            description: 'Update status of saved message for current user',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'updateSavedStatus#'
            },
            response: {
                200: {
                    $ref: 'updateSavedStatusResponse#'
                }
            }
        }
    }, conversationController.updateSaved);

    // delete saved messages
    fastify.delete('/saved/:messageId', {
        schema: {
            description: 'Delete saved message for current user',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],

            response: {
                200: {
                    $ref: 'deleteSavedResponse#'
                }
            }
        }
    }, conversationController.deleteSaved);

    fastify.post('/associateMessage', {
        schema: {
            description: 'React on a message',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'associateMessage#'
            },
            response: {
                200: {
                    $ref: 'associateMessageResponse#'
                }
            }
        }
    }, conversationController.associateMessage);

    fastify.post('/ideationMessage', {
        schema: {
            description: 'Create ideation message',
            tags: ['service:AIResponse'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'createUserMessage#'
            }
            // response: {
            //     200: {
            //        $ref:'associateMessageResponse#'
            //     }
            // }
        }
    }, conversationController.createIdeationMessage);

    fastify.post('/summarize', {
        schema: {
            description: `Summarize the last ${process.env.AI_MESSAGE_PROCESSING_LIMIT || 100} messages of the provided conversation`,
            tags: ['service:AIResponse'],
            security: [{ bearerAuth: [] }],
            body: {
                "allOf": [
                    { $ref: 'conversationMeta#' },
                    {
                        type: 'object',
                        properties: {
                            fromDate: { type: 'string', format: 'date' },
                            toDate: { type: 'string', format: 'date' }
                        }
                    }
                ]
            }
        }
    }, conversationController.summarizeChat);

    fastify.get('/conversations', {
        schema: {
            description: 'Get current user conversations',
            tags: ['service:conversation'],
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
                    page: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    sortedBy: { type: 'string', pattern: '^([-]?[a-zA-Z]+,)*([-]?[a-zA-Z]+)?$' },
                    searchParam: { type: 'string' },
                    advanceSearchField: { type: 'string' },
                    fromDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' },
                    toDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' }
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
            tags: ['service:conversation'],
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

    fastify.post('/leaveConversation', {
        schema: {
            description: 'Leave current conversation',
            tags: ['service:conversationManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                type: 'object',
                required: ['conversationId'],
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    memberId: { type: 'string', format: 'uuid' }
                }
            },
            response: {
                200: {
                    $ref: 'leaveConversationResponse#'
                }
            }
        }
    }, conversationController.leaveConversation);

    fastify.get('/conversationDetails', {
        schema: {
            description: 'Leave current conversation',
            tags: ['service:conversation'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                required: ['conversationId'],
                properties: {
                    conversationId: { type: 'string', format: 'uuid' }
                }
            },
            response: {
                200: {
                    $ref: 'conversationDetailsResponse#'
                }
            }
        }
    }, conversationController.getConversationDetails);


    fastify.post('/toggle', {
        schema: {
            description: 'AI toggle',
            tags: ['service:AIResponse'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'conversationMeta#'
            },
            response: {
                200: {
                    $ref: 'toggleResponse#'
                }
            }
        }
    }, conversationController.toggle);

    fastify.post('/addMembers', {
        schema: {
            description: 'Add members to conversation',
            tags: ['service:conversationManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'addMembers#'
            },
            response: {
                200: {
                    $ref: 'addMemberResponse#'
                }
            }
        }
    }, conversationController.addMembers);

    fastify.post('/createNewAdmin', {
        schema: {
            description: 'Create new admin',
            tags: ['service:conversationManagement'],
            security: [{ bearerAuth: [] }],
            body: { $ref: 'createNewAdmin' },
            response: {
                200: {
                    $ref: 'createNewAdminResponse#'
                }
            }
        }
    }, conversationController.createNewAdmin);

    fastify.post('/removeAdmin', {
        schema: {
            description: 'Remove current admin',
            tags: ['service:conversationManagement'],
            security: [{ bearerAuth: [] }],
            body: { $ref: 'removeAdmin' },
            response: {
                200: {
                    $ref: 'createNewAdminResponse#'
                }
            }
        }
    }, conversationController.removeAdmin);

    fastify.post('/removeMember', {
        schema: {
            description: 'Remove member from conversation',
            tags: ['service:conversationManagement'],
            security: [{ bearerAuth: [] }],
            body: { $ref: 'removeMember' },
            response: {
                200: {
                    $ref: 'createNewAdminResponse#'
                }
            }
        }
    }, conversationController.removeMember);

    fastify.get('/members', {
        schema: {
            description: 'Get current organization members',
            tags: ['service:conversationManagement'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    excludedConversation: { type: 'string', format: 'uuid' },
                    limit: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    page: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    searchParam: { type: 'string' },
                    advanceSearchField: { type: 'string' },
                    fromDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' },
                    toDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' },
                    sortedBy: { type: 'string', pattern: '^([-]?[a-zA-Z]+,)*([-]?[a-zA-Z]+)?$' }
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
            tags: ['service:generic'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    filter: { type: 'string', enum: ['threads', 'drafts', 'saved', 'media'], default: 'threads' },
                    limit: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    page: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    status: { type: 'string', enum: ['In Progress', 'Completed', 'Archived'] },
                    sortedBy: { type: 'string', pattern: '^([-]?[a-zA-Z]+,)*([-]?[a-zA-Z]+)?$' },
                    searchParam: { type: 'string' },
                    advanceSearchField: { type: 'string' },
                    fromDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' },
                    toDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' },
                }
            },
            response: {
                // 200: { $ref: 'getHomeResponse#' }
            }
        }
    }, conversationController.getHomePage);

    fastify.put('/conversation', {
        schema: {
            description: 'Update conversation',
            tags: ['service:conversation'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'updateConversation#'
            },
            response: {
                200: { $ref: 'updateConversationResponse#' }
            }
        }
    }, conversationController.updateConversation);

    fastify.post('/emoji', {
        schema: {
            description: 'Add emoji',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            body: {
                $ref: 'createEmoji#'
            },

            response: {
                200: { $ref: 'postEmojiResponse#' }
            }
        }
    }, conversationController.createEmoji);

    fastify.get('/emoji', {
        schema: {
            description: 'Get emoji',
            tags: ['service:messageManagement'],
            security: [{ bearerAuth: [] }],
            response: {
                200: { $ref: 'getEmojiResponse#' }
            }
        }
    }, conversationController.getEmojis);

    fastify.get('/media', {
        schema: {
            description: 'Get conversation media or all media of the user',
            tags: ['service:generic'],
            security: [{ bearerAuth: [] }],
            querystring: {
                type: 'object',
                properties: {
                    conversationId: { type: 'string', format: 'uuid' },
                    mediaCategory: { type: 'string', enum: ['image', 'video', 'file', 'pdf', 'docs', 'xls'] },
                    limit: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    page: {
                        type: 'string',
                        pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                        description: 'Must be a positive integer'
                    },
                    searchParam: { type: 'string' },
                    advanceSearchField: { type: 'string' },
                    fromDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' },
                    toDate: { type: 'string', format: 'date', description: 'Date format: 2025-08-14' },
                    sortedBy: { type: 'string', pattern: '^([-]?[a-zA-Z]+,)*([-]?[a-zA-Z]+)?$' }
                }
            },
            response: {
                200: {
                    $ref: 'getMediaResponse#'
                }
            }
        }
    }, conversationController.getMedia);

    fastify.post('/upload', {
        schema: {
            description: 'Upload file(s) (limit 10 files and max size of each is 10mb). Allowed formats: jpeg, png, gif, pdf, mp4, doc, docx, ppt, pptx',
            tags: ['service:generic'],
            security: [{ bearerAuth: [] }],
            // response: {
            //     200: {
            //         $ref: 'associateMessageResponse#'
            //     }
            // }
        }
    }, conversationController.uploadFile);

    fastify.put('/removeFile', {
        schema: {
            description: 'delete file(s)',
            tags: ['service:generic'],
            security: [{ bearerAuth: [] }],
            description: 'delete file(s)',
            tags: ['service:generic'],
            body: {
                type: 'object',
                properties: {
                    keys: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                key: { type: 'string' }
                            }
                        }
                    },

                }
            },
            querystring: {
                type: 'object',
                properties: {
                    key: { type: 'string' }, // /upload/1754656891459_ss1234.png

                }
            }
            // response: {
            //     200: {
            //         $ref: 'associateMessageResponse#'
            //     }
            // }
        }
    }, conversationController.deleteFile);


}

module.exports = serviceRoutes;