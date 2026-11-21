const CHANNELS = ['in_app', 'email', 'push', 'sms', 'webhook'];
const nullableString = { type: ['string', 'null'] };

const notificationItem = {
    type: 'object',
    properties: {
        id: { type: 'string' },
        userId: { type: 'string' },
        tenantId: nullableString,
        type: { type: 'string' },
        title: { type: 'string' },
        body: { type: 'string' },
        data: { type: 'object', additionalProperties: true },
        priority: { type: 'string' },
        readAt: nullableString,
        createdAt: { type: 'string' }
    }
};

const preferenceItem = {
    type: 'object',
    properties: {
        type: { type: 'string' },
        channel: { type: 'string' },
        enabled: { type: 'boolean' },
        quietStart: nullableString,
        quietEnd: nullableString,
        timezone: nullableString
    }
};

const schemas = {
    notificationListQuery: {
        $id: 'notificationListQuery',
        type: 'object',
        properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
            unread: { type: 'boolean', default: false }
        },
        additionalProperties: false
    },

    notificationPreferencesUpdate: {
        $id: 'notificationPreferencesUpdate',
        type: 'object',
        required: ['preferences'],
        properties: {
            preferences: {
                type: 'array',
                minItems: 1,
                maxItems: 100,
                items: {
                    type: 'object',
                    properties: {
                        type: { type: 'string', minLength: 1, maxLength: 100 },
                        channel: { type: 'string', enum: [...CHANNELS, '*'] },
                        enabled: { type: 'boolean' },
                        quietStart: { type: ['string', 'null'], pattern: '^([01]?\\d|2[0-3]):[0-5]\\d$' },
                        quietEnd: { type: ['string', 'null'], pattern: '^([01]?\\d|2[0-3]):[0-5]\\d$' },
                        timezone: { type: ['string', 'null'], maxLength: 64 }
                    },
                    additionalProperties: false
                }
            }
        },
        additionalProperties: false
    },

    notificationSend: {
        $id: 'notificationSend',
        type: 'object',
        required: ['userIds', 'title', 'body'],
        properties: {
            userIds: { type: 'array', minItems: 1, maxItems: 1000, items: { type: 'string', format: 'uuid' } },
            title: { type: 'string', minLength: 1, maxLength: 255 },
            body: { type: 'string', minLength: 1, maxLength: 5000 },
            channels: { type: 'array', items: { type: 'string', enum: CHANNELS } },
            tenantId: { type: 'string', maxLength: 255 },
            priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] }
        },
        additionalProperties: false
    },

    notificationDeviceRegister: {
        $id: 'notificationDeviceRegister',
        type: 'object',
        required: ['token'],
        properties: {
            token: { type: 'string', minLength: 1, maxLength: 512 },
            platform: { type: 'string', maxLength: 20 }
        },
        additionalProperties: false
    },

    notificationStatsQuery: {
        $id: 'notificationStatsQuery',
        type: 'object',
        properties: {
            tenantId: { type: 'string', maxLength: 255 },
            period: { type: 'string', enum: ['24h', '7d', '30d'] }
        },
        additionalProperties: false
    },

    notificationResponse: {
        $id: 'notificationResponse',
        type: 'object',
        properties: { success: { type: 'boolean' }, message: { type: 'string' }, data: notificationItem }
    },

    notificationListResponse: {
        $id: 'notificationListResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: notificationItem },
            pagination: {
                type: 'object',
                properties: { page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' } }
            }
        }
    },

    notificationCountResponse: {
        $id: 'notificationCountResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'object', properties: { count: { type: 'integer' } } }
        }
    },

    notificationPreferencesResponse: {
        $id: 'notificationPreferencesResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'array', items: preferenceItem }
        }
    },

    notificationSendResponse: {
        $id: 'notificationSendResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: {
                type: 'object',
                properties: {
                    notificationIds: { type: 'array', items: { type: 'string' } },
                    skippedUsers: { type: 'array', items: { type: 'string' } }
                }
            }
        }
    },

    notificationStatsResponse: {
        $id: 'notificationStatsResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: {
                type: 'object',
                properties: {
                    notifications: { type: 'integer' },
                    read: { type: 'integer' },
                    unread: { type: 'integer' },
                    deliveries: {
                        type: 'object',
                        additionalProperties: {
                            type: 'object',
                            properties: { sent: { type: 'integer' }, failed: { type: 'integer' }, pending: { type: 'integer' }, skipped: { type: 'integer' } }
                        }
                    }
                }
            }
        }
    },

    notificationActionResponse: {
        $id: 'notificationActionResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'object', additionalProperties: true }
        }
    }
};

module.exports = schemas;
