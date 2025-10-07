const schemas = {
    // get current user messages
    messageQueryParam: {
        $id: 'messageQueryParam',
        type: 'object',
        properties: {
            conversationId: {
                type: 'string', format: 'uuid',
                errorMessage: {
                    type: "Conversation ID must be a string",
                    format: "Conversation ID must be a valid UUID"
                }
            },
            type: {
                type: 'string', enum: ['drafts', 'saved', 'threads'],
                errorMessage: {
                    type: "Type must be a string",
                    enum: "Type must be either 'drafts', 'saved', or 'threads'"
                }
            },
            status: {
                type: 'string', enum: ['In Progress', 'Completed', 'Archived'],
                errorMessage: {
                    type: "Status must be a string",
                    enum: "Status must be either 'In Progress', 'Completed', or 'Archived'"
                }
            },
            unread: {
                type: 'string', enum: ['true', 'false'],
                errorMessage: {
                    type: "Unread flag must be a string",
                    enum: "Unread must be either 'true' or 'false'"
                }
            },
            limit: {
                type: 'string',
                pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                description: 'Must be a positive integer',
                errorMessage: {
                    type: "Limit must be a string",
                    pattern: "Limit must be a positive integer without leading zeros"
                }
            },
            page: {
                type: 'string',
                pattern: '^[1-9][0-9]*$',  // Only positive integers, no leading zeros
                description: 'Must be a positive integer',
                errorMessage: {
                    type: "page must be a string",
                    pattern: "page must be a positive integer without leading zeros"
                }
            },
            sortedBy: {
                type: 'string', pattern: '^([-]?[a-zA-Z]+,)*([-]?[a-zA-Z]+)?$',
                errorMessage: {
                    type: "Sort parameter must be a string",
                    pattern: "Invalid sort format. Use comma-separated field names with optional '-' prefix for descending order"
                }
            },
            searchParam: { type: 'string' },
            advanceSearchField: { type: 'string' },
            fromDate: { type: 'string', format: 'date' },
            toDate: { type: 'string', format: 'date' }
        },
        required: [], // All fields are optional
        additionalProperties: false // Reject unknown query parameters
    },

    forwardMessage: {
        $id: 'forwardMessage',
        type: "object",
        properties: {
            messageId: {
                type: "array",
                minItems: 1,
                items: {
                    type: "string",
                    format: "uuid"
                }
            },
            conversationId: {
                type: "array",
                minItems: 1,
                items: {
                    type: "string",
                    format: "uuid"
                }
            }
        },
        required: ["messageId", "conversationId"],
        additionalProperties: false
    },

    forwardMessageResponse: {
        $id: 'forwardMessageResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            message: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        sentAt: { type: "string", format: "date-time" },
                        forwarded: { type: "boolean" },
                        originalMessageId: { type: ["string", "null"], format: "uuid" },
                        senderId: { type: "string", format: "uuid" },
                        content: { type: "string" },
                        conversationId: { type: "string", format: "uuid" },
                        updatedAt: { type: "string", format: "date-time" },
                        createdAt: { type: "string", format: "date-time" },
                        editedAt: { type: ["string", "null"], format: "date-time" },
                        // deletedAt: { type: ["string", "null"], format: "date-time" },
                        receiverId: { type: ["string", "null"], format: "uuid" },
                        parentMessageId: { type: ["string", "null"], format: "uuid" },
                        rootMessageId: { type: ["string", "null"], format: "uuid" },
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
                                    name: { type: 'string' },
                                    // byteSize: { type: 'number' },
                                    // width: { type: 'number' },
                                    // height: { type: 'number' },
                                    // durationMs: { type: 'number' },
                                    createdAt: { type: 'string', format: 'date' },

                                }
                            }
                        },
                    },
                    additionalProperties: false
                }
            }
        },
        additionalProperties: false
    },

    // messagesResponse: {
    //     $id: 'messagesResponse',
    //     description: 'Message response',
    //     type: "object",
    //     properties: {
    //         success: { type: "boolean" },
    //         result: {
    //             type: "array",
    //             items: {
    //                 type: "object",
    //                 properties: {
    //                     id: { type: "string", format: "uuid" },
    //                     forwarded: { type: "boolean" },
    //                     sentAt: { type: "string", format: "date-time" },
    //                     editedAt: { type: ["string", "null"], format: "date-time" },
    //                     deletedAt: { type: ["string", "null"], format: "date-time" },
    //                     content: { type: "string" },
    //                     createdAt: { type: "string", format: "date-time" },
    //                     updatedAt: { type: "string", format: "date-time" },
    //                     conversationId: { type: "string", format: "uuid" },
    //                     senderId: { type: ["string", "null"], format: "uuid" },
    //                     receiverId: { type: ["string", "null"], format: "uuid" },
    //                     parentMessageId: { type: ["string", "null"], format: "uuid" },
    //                     rootMessageId: { type: ["string", "null"], format: "uuid" },
    //                     attachments: {
    //                         type: "array",
    //                         items: {
    //                             type: "object",
    //                             properties: {
    //                                 id: { type: "string", format: "uuid" },
    //                                 storageUri: { type: "string", format: "uri" },
    //                                 mediaCategory: { type: "string" },
    //                                 mimeType: { type: "string" },
    //                                 byteSize: { type: "integer" },
    //                                 width: { type: "integer" },
    //                                 height: { type: "integer" },
    //                                 key: { type: ["string", "null"] },
    //                                 duration: { type: "integer" },
    //                                 createdAt: { type: "string", format: "date-time" },
    //                                 updatedAt: { type: "string", format: "date-time" },
    //                                 deletedAt: { type: ["string", "null"], format: "date-time" },
    //                                 messageId: { type: "string", format: "uuid" }
    //                             },
    //                             additionalProperties: false
    //                         }
    //                     },
    //                     sender: {
    //                         oneOf: [
    //                             {
    //                                 type: "object",
    //                                 properties: {
    //                                     id: { type: "string", format: "uuid" },
    //                                     displayName: { type: "string" }
    //                                 },
    //                                 additionalProperties: false
    //                             },
    //                             { type: "null" }
    //                         ]
    //                     },
    //                     parentMessage: {
    //     type: "object",
    //     properties: {
    //         content: { type: "string" },
    //         sentAt: { type: "string", format: "date" },
    //         createdAt: { type: "string", format: "date" },
    //         updatedAt: { type: "string", format: "date" },
    //         sender: {
    //             type: "object",
    //             properties: {
    //                 email: { type: "string", format: "email" },
    //                 id: { type: "string" },
    //                 displayName: { type: "string" },
    //                 avatarUrl: { type: "string", format: "uri" }
    //             },
    //         }
    //     },
    // },
    //                     reaction: { type: "array" },
    //                     readAt: { type: ["string", "null"], format: "date-time" },
    //                     conversation: {
    //                         oneOf: [
    //                             {
    //                                 type: "object",
    //                                 properties: {
    //                                     id: { type: "string", format: "uuid" },
    //                                     title: { type: "string" },
    //                                     type: { type: "string" },
    //                                     isClosed: { type: "boolean" },
    //                                     public: { type: "boolean" },
    //                                     description: { type: "string" },
    //                                     toggle: { type: "boolean" },
    //                                     lastMessageAt: { type: ["string", "null"], format: "date-time" },
    //                                     lastMessageAttachmentCount: { type: ["string", "null"], format: "date-time" },
    //                                     imageUrl: { type: ["string", "null"], format: "uri" },
    //                                     imageKey: { type: ["string", "null"] },
    //                                     createdAt: { type: "string", format: "date-time" },
    //                                     updatedAt: { type: "string", format: "date-time" },
    //                                     deletedAt: { type: ["string", "null"], format: "date-time" },
    //                                     organizationId: { type: "string", format: "uuid" },
    //                                     createdBy: { type: "string", format: "uuid" }
    //                                 },
    //                                 additionalProperties: false
    //                             },
    //                             { type: "null" }
    //                         ]
    //                     }
    //                 },
    //                 additionalProperties: false
    //             }
    //         },
    //         total: { type: "integer" },
    //         page: { type: "integer" }
    //     },
    //     additionalProperties: false
    // },

    messagesResponse: {
        $id: 'messagesResponse',
        type: "object",
        required: ["success", "result", "total", "page"],
        properties: {
            success: { type: "boolean" },
            total: { type: "integer" },
            page: { type: "integer" },
            result: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        forwarded: { type: "boolean" },
                        pinned: { type: "boolean" },
                        saved: { type: "boolean" },
                        sentAt: { type: ["string", "null"], format: "date-time" },
                        editedAt: { type: ["string", "null"], format: "date-time" },
                        deletedAt: { type: ["string", "null"], format: "date-time" },
                        content: { type: "string" },
                        createdAt: { type: "string", format: "date-time" },
                        updatedAt: { type: "string", format: "date-time" },
                        conversationId: { type: "string", format: "uuid" },
                        senderId: { type: "string", format: "uuid" },
                        receiverId: { type: ["string", "null"], format: "uuid" },
                        parentMessageId: { type: ["string", "null"], format: "uuid" },
                        rootMessageId: { type: ["string", "null"], format: "uuid" },
                        attachments: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    id: { type: "string", format: "uuid" },
                                    storageUri: { type: "string" },
                                    mediaCategory: { type: "string" },
                                    mimeType: { type: "string" },
                                    name: { type: "string" },
                                    byteSize: { type: ["integer", "null"] },
                                    width: { type: "integer" },
                                    height: { type: ["integer", "null"] },
                                    key: { type: ["string", "null"] },
                                    duration: { type: ["integer", "null"] },
                                    createdAt: { type: "string", format: "date-time" },
                                    updatedAt: { type: "string", format: "date-time" },
                                    deletedAt: { type: ["string", "null"], format: "date-time" },
                                    messageId: { type: "string", format: "uuid" }
                                },

                            }
                        },
                        sender: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                displayName: { type: "string" },
                                avatarUrl: { type: "string" }
                            },

                        },
                        parentMessage: {
                            type: "object",
                            properties: {
                                content: { type: "string" },
                                sentAt: { type: "string", format: "date" },
                                createdAt: { type: "string", format: "date" },
                                updatedAt: { type: "string", format: "date" },
                                attachmentLength: { type: "number" },
                                sender: {
                                    type: "object",
                                    properties: {
                                        email: { type: "string", format: "email" },
                                        id: { type: "string" },
                                        displayName: { type: "string" },
                                        avatarUrl: { type: "string", format: "uri" }
                                    },
                                }
                            },
                        },
                        reaction: { type: "array" },
                        readAt: { type: ["string", "null"], format: "date-time" },
                        // Optional extra fields in some responses
                        conversation: {
                            type: ["object", "null"],
                            properties: {
                                id: { type: "string", format: "uuid" },
                                title: { type: ["string", "null"] },
                                type: { type: "string" },
                                description: { type: ["string", "null"] },
                                toggle: { type: "boolean" },
                                lastMessageAt: { type: ["string", "null"], format: "date-time" },
                                lastMessageAttachmentsCount: { type: "integer" },
                                lastMessageAttachmentsType: { type: "string" },
                                imageUrl: { type: ["string", "null"] },
                                imageKey: { type: ["string", "null"] },
                                createdAt: { type: "string", format: "date-time" },
                                updatedAt: { type: "string", format: "date-time" },
                                createdBy: { type: "string", format: "uuid" },
                                creator: {
                                    type: 'object',
                                    properties: {
                                        id: { type: 'string', format: 'uuid' },
                                        displayName: { type: 'string' },
                                        avatarUrl: { type: 'string' },
                                    }
                                }
                            },
                        },
                        status: { type: ["string", "null"] },
                        metaData: {
                            type: ["object", "null"],
                            properties: {
                                offset: { type: "string" },
                                conversationId: { type: "string", format: "uuid" },
                                id: { type: "string", format: "uuid" }
                            },
                        }
                    },
                }
            }
        }
    },

    createUserMessage: {
        $id: 'createUserMessage',
        type: 'object',
        required: ['conversationId', 'content'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            receiverId: { type: 'string', format: 'uuid' },
            parentMessageId: { type: 'string', format: 'uuid' },
            rootMessageId: { type: 'string', format: 'uuid' },
            content: { type: 'string' },
            forwarded: { type: 'boolean' },
            attachments: {
                type: 'array',
                items: {
                    type: 'object',
                    required: ['mediaCategory', 'storageUri'],
                    properties: {
                        mediaCategory: { type: 'string' },
                        storageUri: { type: 'string', format: "uri" },
                        mimeType: { type: 'string' },
                        name: { type: 'string' },
                        key: { type: 'string' }
                        // byteSize: { type: 'number' },
                        // width: { type: 'number' },
                        // height: { type: 'number' },
                        // duration: { type: 'number' },
                    }
                }
            },
            associations: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        id: { type: 'string', format: 'uuid' }
                    }
                }
            },
            sender: {
                type: 'object',
                properties: {
                    id: { type: 'string', format: 'uuid' },
                    displayName: { type: 'string' }
                }
            }
        }
    },

    createUserMessageResponse: {
        $id: 'createUserMessageResponse',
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
                                name: { type: 'string' },
                                // byteSize: { type: 'number' },
                                // width: { type: 'number' },
                                // height: { type: 'number' },
                                // durationMs: { type: 'number' },
                                createdAt: { type: 'string', format: 'date' },

                            }
                        }
                    },

                }

            }
        }
    },

    updateUserMessage: {
        $id: 'updateUserMessage',
        type: 'object',
        required: ['conversationId', 'content'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            content: { type: 'string' },
            forwarded: { type: 'boolean' },
        }
    },

    updateUserMessageResponse: {
        $id: 'updateUserMessageResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
        },
        oneOf: [
            {
                properties: {
                    message: {
                        type: "object",
                        properties: {
                            conversationId: { type: "string", format: "uuid" },
                            content: { type: "string" },
                            forwarded: { type: "boolean" }
                        }
                    }
                }
            },
            {
                properties: {
                    message: { type: "string" }
                }
            }
        ]
    },

    getUserConversationsResponse: {
        $id: 'getUserConversationsResponse',
        properties: {
            success: { type: "boolean" },
            conversations: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        title: { type: "string" },
                        type: { type: "string", enum: ["conclave", "ideation"] },
                        isClosed: { type: "boolean" },
                        public: { type: "boolean" },
                        lastMessageAt: { type: ["string", "null"], format: "date-time" },
                        lastMessageAttachmentsCount: { type: 'integer' },
                        lastMessageAttachmentsType: { type: 'string' },
                        createdAt: { type: "string", format: "date-time" },
                        updatedAt: { type: "string", format: "date-time" },
                        deletedAt: { type: ["string", "null"], format: "date-time" },
                        organizationId: { type: "string", format: "uuid" },
                        description: { type: ["string", "null"] },
                        toggle: { type: "boolean" },
                        createdBy: { type: "string", format: "uuid" },
                        imageUrl: { type: ["string", "null"] },
                        creator: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                displayName: { type: "string" },
                                avatarUrl: { type: ["string", "null"] }
                            },
                            required: ["id", "displayName", "avatarUrl"]
                        },
                        membersCount: { type: "integer" },
                        unreadCount: { type: "string" },
                        lastMessage: { type: "string" },
                        draft: {
                            type: "object",
                            nullable: true,
                            properties: {
                                id: { type: "string", format: "uuid" },
                                forwarded: { type: "boolean" },
                                sentAt: { type: ["string", "null"], format: "date-time" },
                                editedAt: { type: ["string", "null"], format: "date-time" },
                                deletedAt: { type: ["string", "null"], format: "date-time" },
                                content: { type: "string" },
                                createdAt: { type: "string", format: "date-time" },
                                updatedAt: { type: "string", format: "date-time" },
                                conversationId: { type: "string", format: "uuid" },
                                senderId: { type: "string", format: "uuid" },
                                receiverId: { type: ["string", "null"], format: "uuid" },
                                parentMessageId: { type: ["string", "null"], format: "uuid" },
                                rootMessageId: { type: ["string", "null"], format: "uuid" }
                            }
                        },
                        pinMessages: {
                            type: "array",
                            nullable: true,
                            items: {
                                type: "object",
                                properties: {
                                    id: { type: "string", format: "uuid" },
                                    messageId: { type: "string", format: "uuid" },
                                    conversationId: { type: "string", format: "uuid" },
                                    pinnedBy: { type: "string", format: "uuid" },
                                    pinnedAt: { type: "string", format: "date-time" },
                                    createdAt: { type: "string", format: "date-time" },
                                    updatedAt: { type: "string", format: "date-time" },
                                    message: {
                                        type: "object",
                                        properties: {
                                            id: { type: "string", format: "uuid" },
                                            content: { type: "string" },
                                            senderId: { type: "string", format: "uuid" },
                                            sentAt: { type: "string", format: "date-time" }
                                        }
                                    },
                                    pinner: {
                                        type: "object",
                                        properties: {
                                            id: { type: "string", format: "uuid" },
                                            displayName: { type: "string" },
                                            avatarUrl: { type: ["string", "null"] }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            },
            total: { type: "integer" },
            page: { type: "integer" }
        }
    },

    createUserConversation: {
        $id: 'createUserConversation',
        type: 'object',
        required: ['type', 'title'],
        properties: {
            type: {
                type: 'string', enum: ['dm', 'conclave', 'ideation'],
                errorMessage: {
                    type: "Type must be a string",
                    enum: "Invalid type. Must be one of: 'dm', 'conclave', or 'ideation'"
                }
            },
            title: { type: 'string' },
            public: { type: 'boolean' },
            description: { type: 'string' },
            imageUrl: { type: 'string' },
            imageKey: { type: 'string' },
            members: {
                type: 'array',
                minItems: 1,
                items: {
                    type: 'object',
                    required: ['id'],
                    properties: {
                        id: { type: 'string', format: 'uuid' }
                    }
                }
            }
        }
    },

    // createUserConversationResponse: {
    //     $id: 'createUserConversationResponse',
    //     type: 'object',
    //     properties: {
    //         success: { type: 'boolean' },
    //         conversation: {
    //             type: 'object',
    //             properties: {
    //                 id: { type: 'string', format: 'uuid' },
    //                 type: { type: 'string' },
    //                 title: { type: 'string' },
    //                 createdAt: { type: 'string', format: 'date' },
    //                 lastMessageAt: { type: 'string', format: 'date' },
    //                 lastMessageAttachmentCount: { type: 'string', format: 'date' },
    //                 isClosed: { type: 'boolean' },
    //                 public: { type: 'boolean' },
    //             }
    //         }
    //     }
    // },

    createUserConversationResponse: {
        $id: 'createUserConversationResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            conversation: {
                type: "object",
                properties: {
                    id: { type: "string", format: "uuid" },
                    isClosed: { type: "boolean" },
                    toggle: { type: "boolean" },
                    type: { type: "string" },
                    title: { type: "string" },
                    public: { type: "boolean" },
                    description: { type: "string" },
                    createdBy: { type: "string", format: "uuid" },
                    organizationId: { type: "string", format: "uuid" },
                    lastMessageAt: { type: "string", format: "date-time" },
                    lastMessageAttachmentsCount: { type: "integer" },
                    lastMessageAttachmentsType: { type: "string" },
                    members: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                joinedAt: { type: "string", format: "date-time" },
                                role: { type: "string" },
                                conversationId: { type: "string", format: "uuid" },
                                userId: { type: "string", format: "uuid" },
                                updatedAt: { type: "string", format: "date-time" },
                                createdAt: { type: "string", format: "date-time" },
                                leftAt: { type: ["string", "null"], format: "date-time" },
                                mutedAt: { type: ["string", "null"], format: "date-time" },
                                archivedAt: { type: ["string", "null"], format: "date-time" },
                                deletedAt: { type: ["string", "null"], format: "date-time" }
                            }
                        }
                    },
                    updatedAt: { type: "string", format: "date-time" },
                    createdAt: { type: "string", format: "date-time" },
                    imageUrl: { type: ["string", "null"] },
                    imageKey: { type: ["string", "null"] },
                    deletedAt: { type: ["string", "null"], format: "date-time" }
                }
            }
        }
    },


    createUserDrafts: {
        $id: 'createUserDrafts',
        type: 'object',
        required: ['conversationId', 'content'],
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
                        name: { type: 'string' },
                        byteSize: { type: 'number' },
                        width: { type: 'number' },
                        height: { type: 'number' },
                        duration: { type: 'number' },
                    }
                }
            }
        }
    },

    updateSavedStatus: {
        $id: 'updateSavedStatus',
        type: 'object',
        required: ['messageId', 'conversationId', 'status'],
        properties: {
            messageId: { type: 'string', format: 'uuid' },
            conversationId: { type: 'string', format: 'uuid' },
            status: {
                type: 'string', enum: ['In Progress', 'Completed', 'Archived'],
                errorMessage: {
                    type: "Status must be a string value",
                    enum: "Invalid status. Must be one of: 'In Progress', 'Completed', or 'Archived'"
                }
            }
        }
    },

    updateSavedStatusResponse: {
        $id: 'updateSavedStatusResponse',
        description: 'User Saved Message',
        type: "object",
        properties: {
            success: { type: "boolean" },
            messages: { type: "string" }
        },
        additionalProperties: false
    },

    messageMetaResponse: {
        $id: 'messageMetaResponse',
        type: "object",
        properties: {
            offset: { type: "integer" },
            id: { type: "string", format: "uuid" },
            forwarded: { type: "boolean" },
            sentAt: { type: "string", format: "date-time" },
            editedAt: { type: "string", format: "date-time" },
            deletedAt: { type: ["string", "null"], format: "date-time" },
            content: { type: "string" },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
            conversationId: { type: "string", format: "uuid" },
            senderId: { type: "string", format: "uuid" },
            receiverId: { type: ["string", "null"], format: "uuid" },
            parentMessageId: { type: ["string", "null"], format: "uuid" },
            rootMessageId: { type: ["string", "null"], format: "uuid" }
        },
        additionalProperties: false
    },

    createSaved: {
        $id: 'createSaved',
        description: 'User Saved Message',
        type: 'object',
        properties: {
            messageId: { type: 'string', format: 'uuid' },
            conversationId: { type: 'string', format: 'uuid' },
        }
    },

    createSavedResponse: {
        $id: 'createSavedResponse',
        type: 'object',
        properties: {
            success: { type: "boolean" },
            messages: {
                type: "object",
                properties: {
                    messageId: { type: "string", format: "uuid" },
                    userId: { type: "string", format: "uuid" },
                    status: { type: "string" },
                    conversationId: { type: "string", format: "uuid" },
                    updatedAt: { type: "string", format: "date-time" },
                    createdAt: { type: "string", format: "date-time" }
                },
                additionalProperties: false
            }
        },
        additionalProperties: false
    },

    deleteSavedResponse: {
        $id: 'deleteSavedResponse',
        description: 'User unsaved Message',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            messages: { type: 'string' }
            // messages: {
            //     type: 'object',
            //     properties: {
            //         id: { type: 'string', format: 'uuid' },
            //         status: { type: 'string' }
            //     }
            // }
        }
    },

    addMembers: {
        $id: 'addMembers',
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
    },

    addMemberResponse: {
        $id: 'addMemberResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            message: { type: "string" }
        },
        additionalProperties: false
    },

    updateConversation: {
        $id: 'updateConversation',
        type: 'object',
        required: ['conversationId'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            description: { type: 'string' }
        }
    },

    updateConversationResponse: {
        $id: 'updateConversationResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            conversation: {
                type: "object",
                properties: {
                    id: { type: "string", format: "uuid" },
                    title: { type: "string" },
                    type: { type: "string" },
                    isClosed: { type: "boolean" },
                    public: { type: "boolean" },
                    description: { type: "string" },
                    toggle: { type: "boolean" },
                    lastMessageAt: { type: "string", format: "date-time" },
                    lastMessageAttachmentsCount: { type: "integer" },
                    lastMessageAttachmentsType: { type: "string" },
                    imageUrl: { type: ["string", "null"], format: "uri" },
                    imageKey: { type: ["string", "null"] },
                    createdAt: { type: "string", format: "date-time" },
                    updatedAt: { type: "string", format: "date-time" },
                    deletedAt: { type: ["string", "null"], format: "date-time" },
                    organizationId: { type: "string", format: "uuid" },
                    createdBy: { type: "string", format: "uuid" }
                }
            }
        }
    },

    createEmoji: {
        $id: 'createEmoji',
        type: 'object',
        properties: {
            symbol: { type: 'string' },
            description: { type: 'string' },
            keyWords: { type: 'string' },
        }
    },

    // conversationDetailsResponse: {
    //     $id: 'conversationDetailsResponse',
    //     properties: {
    //         result: {
    //             type: "object",
    //             properties: {
    //                 id: { type: "string", format: "uuid" },
    //                 title: { type: "string" },
    //                 type: { type: "string" },
    //                 isClosed: { type: "boolean" },
    //                 public: { type: "boolean" },
    //                 description: { type: "string" },
    //                 toggle: { type: "boolean" },
    //                 lastMessageAt: { type: "string", format: "date-time" },
    //                 lastMessageAttachmentCount: { type: "string", format: "date-time" },
    //                 imageUrl: { type: ["string", "null"], format: "uri" },
    //                 imageKey: { type: ["string", "null"] },
    //                 createdAt: { type: "string", format: "date-time" },
    //                 updatedAt: { type: "string", format: "date-time" },
    //                 deletedAt: { type: ["string", "null"], format: "date-time" },
    //                 organizationId: { type: "string", format: "uuid" },
    //                 createdBy: { type: "string", format: "uuid" },
    //                 creator: {
    //                     type: 'object',
    //                     properties: {
    //                         id: { type: 'string', format: 'uuid' },
    //                         displayName: { type: 'string' },
    //                         avatarUrl: { type: 'string' },
    //                     }
    //                 },
    //                 members: {
    //                     type: "array",
    //                     items: {
    //                         type: "object",
    //                         properties: {
    //                             role: { type: "string" },
    //                             joinedAt: { type: "string", format: "date-time" },
    //                             members: {
    //                                 type: "object",
    //                                 properties: {
    //                                     id: { type: "string", format: "uuid" },
    //                                     email: { type: "string", format: "email" },
    //                                     name: { type: ["string", "null"] },
    //                                     displayName: { type: "string" },
    //                                     avatarUrl: { type: ["string", "null"] },
    //                                     avatarKey: { type: ["string", "null"] },
    //                                     status: { type: "string" },
    //                                     emailVerified: { type: "boolean" },
    //                                     emailVerificationToken: { type: ["string", "null"] },
    //                                     passwordResetToken: { type: ["string", "null"] },
    //                                     passwordResetExpires: { type: ["string", "null"], format: "date-time" },
    //                                     lastLoginAt: { type: ["string", "null"], format: "date-time" },
    //                                     loginAttempts: { type: "integer" },
    //                                     lockedUntil: { type: ["string", "null"], format: "date-time" },
    //                                     bio: { type: ["string", "null"] },
    //                                     createdAt: { type: "string", format: "date-time" },
    //                                     updatedAt: { type: "string", format: "date-time" },
    //                                     deletedAt: { type: ["string", "null"], format: "date-time" },
    //                                     organizationId: { type: "string", format: "uuid" }
    //                                 },
    //                                 additionalProperties: false
    //                             }
    //                         },
    //                         additionalProperties: false
    //                     }
    //                 }
    //             },
    //             additionalProperties: false
    //         },
    //         attachments: { type: "array" }
    //     },
    //     additionalProperties: false
    // },


    conversationDetailsResponse: {
        $id: 'conversationDetailsResponse',
        type: "object",
        properties: {
            result: {
                type: "object",
                properties: {
                    id: { type: "string", format: "uuid" },
                    title: { type: "string" },
                    type: { type: "string" },
                    isClosed: { type: "boolean" },
                    public: { type: "boolean" },
                    description: { type: "string" },
                    toggle: { type: "boolean" },
                    lastMessageAt: { type: "string", format: "date-time" },
                    lastMessageAttachmentsCount: { type: "integer" },
                    lastMessageAttachmentsType: { type: "string" },
                    imageUrl: { type: ["string", "null"] },
                    imageKey: { type: ["string", "null"] },
                    createdAt: { type: "string", format: "date-time" },
                    updatedAt: { type: "string", format: "date-time" },

                    organizationId: { type: "string", format: "uuid" },
                    createdBy: { type: "string", format: "uuid" },
                    creator: {
                        type: "object",
                        properties: {
                            displayName: { type: "string" },
                            avatarUrl: { type: "string" },
                            id: { type: "string", format: "uuid" },
                            email: { type: "string", format: "email" }
                        }
                    },
                    members: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                role: { type: "string" },
                                joinedAt: { type: "string", format: "date-time" },
                                members: {
                                    type: "object",
                                    properties: {
                                        id: { type: "string", format: "uuid" },
                                        email: { type: "string", format: "email" },
                                        name: { type: ["string", "null"] },
                                        displayName: { type: "string" },
                                        avatarUrl: { type: ["string", "null"] },

                                        bio: { type: ["string", "null"] },
                                        // organizationId: { type: "string", format: "uuid" }
                                    }
                                }
                            }
                        }
                    }
                }
            },
            attachments: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        storageUri: { type: "string", format: "uri" },
                        mediaCategory: { type: "string" },
                        name: { type: "string" },
                        mimeType: { type: "string" },
                        key: { type: "string" },
                        duration: { type: ["integer", "null"] },
                        createdAt: { type: "string", format: "date-time" },
                        updatedAt: { type: "string", format: "date-time" },
                        // messageId: { type: "string", format: "uuid" },
                        message: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                senderId: { type: "string", format: "uuid" },
                                createdAt: { type: "string", format: "date-time" },
                                sentAt: { type: "string", format: "date-time" }
                            }
                        }
                    }
                }
            }
        }
    },

    associateMessage: {
        $id: 'associateMessage',
        type: 'object',
        properties: {
            messageId: { type: 'string', format: 'uuid' },
            conversationId: { type: 'string', format: 'uuid' },
            userId: { type: 'string', format: 'uuid' },
            emoji: { type: 'string', format: 'uuid' },
        }
    },

    associateMessageResponse: {
        $id: 'associateMessageResponse',
        type: 'object',
        properties: {
            success: { type: "boolean" },
            result: {
                type: 'object',
                properties: {
                    messageId: { type: 'string', format: 'uuid' },
                    userId: { type: 'string', format: 'uuid' },
                    emoji: { type: 'string', format: 'uuid' },
                    associationType: { type: 'string' },
                }
            }
        }
    },

    deleteMessage: {
        $id: 'deleteMessage',
        type: 'object',
        properties: {
            "messageId": { type: 'string', format: 'uuid' }
        }
    },

    deleteMessageResponse: {
        $id: 'deleteMessageResponse',
        description: 'User delete Message',
        type: "object",
        properties: {
            success: { type: "boolean" },
            messages: { type: "string" }
        },
        additionalProperties: false
    },

    createUserDraftsResponse: {
        $id: 'createUserDraftsResponse',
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
                                name: { type: 'string' },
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
    },

    updateUserDrafts: {
        $id: 'updateUserDrafts',
        type: 'object',
        required: ['conversationId', 'content'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            parentMessageId: { type: 'string', format: 'uuid' },
            rootMessageId: { type: 'string', format: 'uuid' },
            content: { type: 'string' },
        }
    },

    deleteUserDrafts: {
        $id: 'deleteUserDrafts',
        type: "object",
        properties: {
            conversationId: {
                type: "array",
                minItems: 1,
                items: {
                    type: "string",
                    format: "uuid"
                }
            }
        },
        required: ["conversationId"],
        additionalProperties: false
    },

    pinMessage: {
        $id: 'pinMessage',
        type: 'object',
        properties: {
            messageId: {
                type: 'string',
                format: 'uuid',
                errorMessage: {
                    type: 'Message ID must be a string.',
                    format: 'Message ID must be a valid UUID.'
                }
            }
        },
        required: ['messageId'],
        errorMessage: {
            required: {
                messageId: 'Message ID is required.'
            },
            type: 'Payload must be an object.'
        }
    },

    pinMessageResponse: {
        $id: 'pinMessageResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            pinMessage: {
                type: 'object',
                properties: {
                    id: { type: 'string', format: 'uuid' },
                    pinnedAt: { type: 'string', format: 'date-time' },
                    messageId: { type: 'string', format: 'uuid' },
                    conversationId: { type: 'string', format: 'uuid' },
                    pinnedBy: { type: 'string', format: 'uuid' },
                    createdAt: { type: 'string', format: 'date-time' }
                },
                additionalProperties: false
            }
        },
        additionalProperties: false
    },

    unPinMessageResponse: {
        $id: 'unPinMessageResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            unPinMessage: {
                type: 'object',
                properties: {
                    id: { type: 'string', format: 'uuid' },
                    pinnedAt: { type: 'string', format: 'date-time' },
                    messageId: { type: 'string', format: 'uuid' },
                    conversationId: { type: 'string', format: 'uuid' },
                    pinnedBy: { type: 'string', format: 'uuid' },
                    createdAt: { type: 'string', format: 'date-time' }
                },
                additionalProperties: false
            }
        },
        additionalProperties: false
    },

    createNewAdmin: {
        $id: 'createNewAdmin',
        type: 'object',
        required: ['conversationId', 'newAdminId'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            newAdminId: { type: 'string', format: 'uuid' },
        }
    },


    createNewAdminResponse: {
        $id: 'createNewAdminResponse',
        properties: {
            message: { type: "string" },
            details: {
                type: "object",
                properties: {
                    id: { type: "string", format: "uuid" },
                    displayName: { type: "string" },
                    avatarUrl: { type: ["string", "null"], format: "uri" },
                    bio: { type: ["string", "null"] },
                    joinedAt: { type: "string", format: "date-time" }
                },
                additionalProperties: false
            }
        },
        additionalProperties: false
    },

    removeAdmin: {
        $id: 'removeAdmin',
        type: 'object',
        required: ['conversationId', 'adminId'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            adminId: { type: 'string', format: 'uuid' },
        }
    },

    removeMember: {
        $id: 'removeMember',
        type: 'object',
        required: ['conversationId', 'memberId'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            memberId: { type: 'string', format: 'uuid' },
        }
    },

    leaveConversationResponse: {
        $id: 'leaveConversationResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            affectedCount: { type: "number" },
            message: { type: "string" }
        },
        additionalProperties: false
    },

    toggleResponse: {
        $id: 'toggleResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            message: { type: "string" },
            toggle: { type: "boolean" }
        },
        additionalProperties: false
    },

    getHomeResponse: {
        $id: 'getHomeResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            total: { type: "number" },
            page: { type: "number" },

            // Case 1: attachments response
            result: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        storageUri: { type: "string" },
                        mediaCategory: { type: "string" },
                        mimeType: { type: "string" },
                        name: { type: "string" },
                        createdAt: { type: "string", format: "date-time" },
                        message: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                content: { type: "string" },
                                sentAt: { type: "string", format: "date-time" },
                                sender: {
                                    type: ["object", "null"],
                                    properties: {
                                        id: { type: "string", format: "uuid" },
                                        displayName: { type: "string" },
                                        avatarUrl: { type: "string" }
                                    }
                                }
                            }
                        },
                        conversation: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                title: { type: "string" },
                                imageUrl: { type: "string" },
                                imageKey: { type: "string" },
                            }
                        }
                    }
                }
            },

            // Case 2: conversations response
            conversations: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        title: { type: "string" },
                        type: { type: "string" },
                        isClosed: { type: "boolean" },
                        public: { type: "boolean" },
                        lastMessageAt: { type: ["string", "null"], format: "date-time" },
                        lastMessageAttachmentsCount: { type: "integer" },
                        lastMessageAttachmentsType: { type: "string" },
                        createdAt: { type: "string", format: "date-time" },
                        updatedAt: { type: "string", format: "date-time" },
                        deletedAt: { type: ["string", "null"], format: "date-time" },
                        organizationId: { type: "string", format: "uuid" },
                        description: { type: ["string", "null"] },
                        toggle: { type: "boolean" },
                        createdBy: { type: "string", format: "uuid" },
                        lastMessage: { type: "string" },
                        draft: {
                            type: "object",
                            properties: {
                                content: { type: "string" },
                                createdAt: { type: "string", format: 'date-time' },
                                senderId: { type: "string", format: 'uuid' }
                            }
                        },
                        pinMessages: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    id: { type: "string", format: "uuid" },
                                    messageId: { type: "string", format: "uuid" },
                                    conversationId: { type: "string", format: "uuid" },
                                    pinnedBy: { type: "string", format: "uuid" },
                                    pinnedAt: { type: "string", format: "date-time" },
                                    message: {
                                        type: "object",
                                        properties: {
                                            content: { type: "string" }
                                        }
                                    },
                                    pinner: {
                                        type: "object",
                                        properties: {
                                            displayName: { type: "string" }
                                        }
                                    }
                                }
                            }
                        },
                        imageUrl: { type: ["string", "null"] }
                    }
                }
            }
        },

        // Case 3: messages response
        anyOf: [
            {
                properties: {
                    result: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                forwarded: { type: "boolean" },
                                sentAt: { type: ["string", "null"], format: "date-time" },
                                editedAt: { type: ["string", "null"], format: "date-time" },
                                deletedAt: { type: ["string", "null"], format: "date-time" },
                                content: { type: "string" },
                                createdAt: { type: "string", format: "date-time" },
                                updatedAt: { type: "string", format: "date-time" },
                                conversationId: { type: "string", format: "uuid" },
                                senderId: { type: "string", format: "uuid" },
                                receiverId: { type: ["string", "null"], format: "uuid" },
                                parentMessageId: { type: ["string", "null"], format: "uuid" },
                                rootMessageId: { type: ["string", "null"], format: "uuid" },
                                attachments: { type: "array" },
                                sender: {
                                    type: "object",
                                    properties: {
                                        id: { type: "string", format: "uuid" },
                                        displayName: { type: "string" }
                                    }
                                },
                                parentMessage: {
                                    type: "object",
                                    properties: {
                                        content: { type: "string" },
                                        sentAt: { type: "string", format: "date" },
                                        createdAt: { type: "string", format: "date" },
                                        updatedAt: { type: "string", format: "date" },
                                        sender: {
                                            type: "object",
                                            properties: {
                                                email: { type: "string", format: "email" },
                                                id: { type: "string" },
                                                displayName: { type: "string" },
                                                avatarUrl: { type: "string", format: "uri" }
                                            },
                                        }
                                    },
                                },
                                reaction: { type: "array" },
                                conversation: {
                                    type: "object",
                                    properties: {
                                        id: { type: "string", format: "uuid" },
                                        title: { type: "string" },
                                        type: { type: "string" },
                                        isClosed: { type: "boolean" },
                                        public: { type: "boolean" },
                                        description: { type: ["string", "null"] },
                                        toggle: { type: "boolean" },
                                        lastMessageAt: { type: ["string", "null"], format: "date-time" },
                                        lastMessageAttachmentsCount: { type: "integer" },
                                        lastMessageAttachmentsType: { type: "string" },
                                        imageUrl: { type: ["string", "null"] },
                                        imageKey: { type: ["string", "null"] },
                                        createdAt: { type: "string", format: "date-time" },
                                        updatedAt: { type: "string", format: "date-time" },
                                        deletedAt: { type: ["string", "null"], format: "date-time" },
                                        organizationId: { type: "string", format: "uuid" },
                                        createdBy: { type: "string", format: "uuid" }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        ]
    },

    getMediaResponse: {
        $id: 'getMediaResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            total: { type: "number" },
            page: { type: "number" },
            result: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        storageUri: { type: "string" },
                        mediaCategory: { type: "string" },
                        mimeType: { type: "string" },
                        name: { type: "string" },
                        createdAt: { type: "string", format: "date-time" },
                        message: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                content: { type: "string" },
                                sentAt: { type: "string", format: "date-time" },
                                sender: {
                                    type: ["object", "null"],
                                    properties: {
                                        id: { type: "string", format: "uuid" },
                                        displayName: { type: "string" },
                                        avatarUrl: { type: "string" }
                                    }
                                }
                            }
                        },
                        conversation: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                title: { type: "string" }
                            }
                        }
                    }
                }
            }
        }
    },

    // fileUpload: {
    //     type: 'object',
    //     required: ['file'],
    //     properties: {
    //         file: {
    //             type: 'object',
    //             // This is a custom property we'll check in the preHandler hook
    //             // __isMultipartFile: { type: 'boolean', const: true }
    //         }
    //     }
    // },
    // // This will be used by our custom validator
    // __fileValidation: {
    //     allowedTypes: [
    //         'image/jpeg',
    //         'image/png',
    //         'image/gif',
    //         'application/pdf',
    //         'video/mp4'
    //     ],
    //     maxFileSize: 10 * 1024 * 1024 // 10MB
    // }

    postEmojiResponse: {
        $id: 'postEmojiResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            id: { type: "string", format: "uuid" },
            symbol: { type: "string" },          // emoji ka unicode character
            description: { type: "string" },
            keyWords: { type: "string" },
            updatedAt: { type: "string", format: "date-time" },
            createdAt: { type: "string", format: "date-time" }
        }
    },

    getEmojiResponse: {
        $id: 'getEmojiResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            result: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        symbol: { type: "string" },
                        description: { type: "string" },
                        keyWords: { type: "string" },
                        createdAt: { type: "string", format: "date-time" },
                        updatedAt: { type: "string", format: "date-time" }
                    }
                }
            }
        }
    },

    conversationMeta: {
        $id: 'conversationMeta',
        type: 'object',
        required: ['conversationId'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
        }
    },

    advanceSearchParams: {
        $id: 'advanceSearchParams',
        type: 'object',
        properties: {
            advanceSearchField: { type: 'string' },
            fromDate: { type: 'string', format: 'date' },
            toDate: { type: 'string', format: 'date' },
        }
    },

    summarizeConversation: {
        $id: 'summarizeConversation',
        type: 'object',
        properties: {
            conversationId: {
                type: "string",
                format: "uuid"
            },
            fromDate: {
                type: "string",
                format: "date"
            },
            toDate: {
                type: "string",
                format: "date"
            }
        },
        required: ["conversationId"],
        additionalProperties: false
    },

    createPinMessage: {
        $id: 'createPinMessage',
        type: "object",
        properties: {
            messageId: {
                type: "string",
                format: "uuid",
                errorMessage: {
                    type: "Message ID must be a string",
                    format: "Message ID must be a valid UUID"
                }
            },
            conversationId: {
                type: "string",
                format: "uuid",
                errorMessage: {
                    type: "Conversation ID must be a string",
                    format: "Conversation ID must be a valid UUID"
                }
            }
        },
        required: ["messageId", "conversationId"],
        additionalProperties: false
    },

    createPinMessageResponse: {
        $id: 'createPinMessageResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            message: { type: "string" }
        },
        additionalProperties: false
    },

    getPinMessagesResponse: {
        $id: 'getPinMessagesResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            pinMessages: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        id: { type: "string", format: "uuid" },
                        messageId: { type: "string", format: "uuid" },
                        conversationId: { type: "string", format: "uuid" },
                        pinnedBy: { type: "string", format: "uuid" },
                        pinnedAt: { type: "string", format: "date-time" },
                        createdAt: { type: "string", format: "date-time" },
                        updatedAt: { type: "string", format: "date-time" },
                        message: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                content: { type: "string" },
                                sentAt: { type: "string", format: "date-time" },
                                senderId: { type: "string", format: "uuid" },
                                sender: {
                                    type: "object",
                                    properties: {
                                        id: { type: "string", format: "uuid" },
                                        displayName: { type: "string" },
                                        avatarUrl: { type: ["string", "null"] }
                                    }
                                }
                            }
                        },
                        pinner: {
                            type: "object",
                            properties: {
                                id: { type: "string", format: "uuid" },
                                displayName: { type: "string" },
                                avatarUrl: { type: ["string", "null"] }
                            }
                        }
                    }
                }
            }
        },
        additionalProperties: false
    },

    unpinMessage: {
        $id: 'unpinMessage',
        type: "object",
        properties: {
            pinId: {
                type: "string",
                format: "uuid",
                errorMessage: {
                    type: "Pin ID must be a string",
                    format: "Pin ID must be a valid UUID"
                }
            }
        },
        required: ["pinId"],
        additionalProperties: false
    },

    beatMessage: {
        $id: 'beatMessage',
        type: 'object',
        required: ['conversationId'],
        additionalProperties: false,
        errorMessage: {
            required: {
                conversationId: 'Conversation ID is required'
            }
        },
        properties: {
            conversationId: { type: 'string', format: 'uuid' }
        }
    }
}

module.exports = schemas