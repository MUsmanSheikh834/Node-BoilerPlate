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

    messagesResponse: {
        $id: 'messagesResponse',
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
                        attachments: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    id: { type: 'string', format: 'uuid' },
                                    messageId: { type: 'string', format: 'uuid' },
                                    mediaCategory: {
                                        type: 'string',
                                        enum: ['image', 'video', 'file', 'pdf', 'docs', 'xls']
                                    },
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

    getUserConversationsResponse: {
        $id: 'getUserConversationsResponse',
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

    createUserConversationResponse: {
        $id: 'createUserConversationResponse',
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
    },

    createSaved: {
        $id: 'createdSaved',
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
    },

    deleteSavedResponse: {
        $id: 'deleteSavedResponse',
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

    createEmoji: {
        $id: 'createEmoji',
        type: 'object',
        properties: {
            symbol: { type: 'string' },
            description: { type: 'string' },
            keyWords: { type: 'string' },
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
            messageId: { type: 'string', format: 'uuid' },
            userId: { type: 'string', format: 'uuid' },
            emoji: { type: 'string', format: 'uuid' },
            associationType: { type: 'string' },
        }
    },

    deleteMessageResponse: {
        $id: 'deleteMessageResponse',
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


    createNewAdmin: {
        $id: 'createNewAdmin',
        type: 'object',
        required: ['conversationId', 'newAdminId'],
        properties: {
            conversationId: { type: 'string', format: 'uuid' },
            newAdminId: { type: 'string', format: 'uuid' },
        }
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
    }
}

module.exports = schemas