const schemas = {
    userCreate: {
        $id: 'userCreate',
        type: "object",
        required: ["email", "username", "password", "firstName", "lastName"],
        properties: {
            email: {
                type: "string",
                format: "email",
                transform: ["trim", "toLowerCase"],
                errorMessage: {
                    format: "Please provide a valid email address",
                    _: "Email is required"
                }
            },
            username: {
                type: "string",
                pattern: "^[a-zA-Z0-9]+$",
                minLength: 3,
                maxLength: 30,
                transform: ["trim", "toLowerCase"],
                errorMessage: {
                    pattern: "Username must contain only letters and numbers",
                    minLength: "Username must be at least 3 characters long",
                    maxLength: "Username cannot exceed 30 characters",
                    _: "Username is required"
                }
            },
            password: {
                type: "string",
                minLength: 8,
                maxLength: 128,
                pattern: "^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*])",
                errorMessage: {
                    minLength: "Password must be at least 8 characters long",
                    pattern: "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
                    _: "Password is required"
                }
            },
            firstName: {
                type: "string",
                minLength: 2,
                maxLength: 50,
                transform: ["trim"],
                errorMessage: {
                    minLength: "First name must be at least 2 characters long",
                    maxLength: "First name cannot exceed 50 characters",
                    _: "First name is required"
                }
            },
            lastName: {
                type: "string",
                minLength: 2,
                maxLength: 50,
                transform: ["trim"],
                errorMessage: {
                    minLength: "Last name must be at least 2 characters long",
                    maxLength: "Last name cannot exceed 50 characters",
                    _: "Last name is required"
                }
            },
            role: {
                type: "string",
                enum: ["user", "admin", "moderator"],
                default: "user"
            },
            phone: {
                type: "string",
                pattern: "^\\+?[1-9]\\d{1,14}$",
                errorMessage: {
                    pattern: "Please provide a valid phone number"
                }
            },
            dateOfBirth: {
                type: "string",
                format: "date-time",
                formatMaximum: "now",
                errorMessage: {
                    formatMaximum: "Date of birth cannot be in the future"
                }
            },
            address: {
                type: "object",
                required: ["street", "city", "state", "country", "postalCode"],
                properties: {
                    street: { type: "string" },
                    city: { type: "string" },
                    state: { type: "string" },
                    country: { type: "string" },
                    postalCode: { type: "string" }
                }
            }
        }
    },
    emailVerification: {
        $id: 'emailVerification',
        type: "object",
        required: ["email","otp"],
        properties: {
            email: {
                type: "string",
                format: "email",
                transform: ["trim", "toLowerCase"],
                errorMessage: {
                    format: "Please provide a valid email address",
                    _: "Email is required"
                }
            },
            otp: {
                type: "string",
                errorMessage: {
                    _: "OTP is required"
                }
            }
        }
        
    },
    userDeviceReg: {
        $id: 'userDeviceReg',
        type: 'object',
        required: ['deviceId', 'platform', 'fcmToken'],
        properties: {
            deviceId: {
                type: 'string',
                format: 'uuid',
                errorMessage: {
                    format: 'Device ID must be a valid UUID',
                    _: 'Device ID is required'
                }
            },
            platform: {
                type: 'string',
                enum: ['android', 'web'],
                errorMessage: {
                    enum: 'Platform must be either android or web',
                    _: 'Platform is required'
                }
            },
            fcmToken: {
                type: 'string',
                errorMessage: {
                    _: 'FCM token is required'
                }
            }
        },
        errorMessage: {
            required: {
                deviceId: 'Device ID is required',
                platform: 'Platform is required',
                fcmToken: 'FCM token is required'
            }
        }
    },

    userDeviceUpdate: {
        $id: 'userDeviceUpdate',
        type: 'object',
        required: ['fcmToken', 'deviceId'],
        properties: {
            fcmToken: {
                type: 'string',
                errorMessage: {
                    _: 'FCM token is required'
                }
            },
            deviceId: {
                type: 'string',
                format: 'uuid',
                errorMessage: {
                    format: 'Device ID must be a valid UUID',
                    _: 'Device ID is required'
                }
            }
        },
        errorMessage: {
            required: {
                fcmToken: 'FCM token is required',
                deviceId: 'Device ID is required'
            }
        }
    },

    userCreateResponse: {
        $id: 'userCreateResponse',
        description: 'User registered successfully',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: {
                type: 'object',
                properties: {
                    id: { type: 'string' },
                    email: { type: 'string' },
                    username: { type: 'string' }
                }
            }
        }
    },

    userUpdate: {
        $id: 'userUpdate',
        type: "object",
        minProperties: 1,  // Equivalent to Joi's .min(1)
        properties: {
            email: {
                type: "string",
                format: "email",
                transform: ["trim", "toLowerCase"],
                errorMessage: {
                    format: "Please provide a valid email address"
                }
            },
            username: {
                type: "string",
                pattern: "^[a-zA-Z0-9]+$",  // alphanum
                minLength: 3,
                maxLength: 30,
                transform: ["trim", "toLowerCase"],
                errorMessage: {
                    pattern: "Username must contain only letters and numbers",
                    minLength: "Username must be at least 3 characters long",
                    maxLength: "Username cannot exceed 30 characters"
                }
            },
            firstName: {
                type: "string",
                minLength: 2,
                maxLength: 50,
                transform: ["trim"],
                errorMessage: {
                    minLength: "First name must be at least 2 characters long",
                    maxLength: "First name cannot exceed 50 characters"
                }
            },
            lastName: {
                type: "string",
                minLength: 2,
                maxLength: 50,
                transform: ["trim"],
                errorMessage: {
                    minLength: "Last name must be at least 2 characters long",
                    maxLength: "Last name cannot exceed 50 characters"
                }
            },
            phone: {
                type: "string",
                pattern: "^\\+?[1-9]\\d{1,14}$",
                errorMessage: {
                    pattern: "Please provide a valid phone number"
                }
            },
            dateOfBirth: {
                type: "string",
                format: "date-time",
                formatMaximum: "now",
                errorMessage: {
                    formatMaximum: "Date of birth cannot be in the future"
                }
            },
            address: {
                type: "object",
                required: ["street", "city", "state", "country", "postalCode"],
                properties: {
                    street: { type: "string" },
                    city: { type: "string" },
                    state: { type: "string" },
                    country: { type: "string" },
                    postalCode: { type: "string" }
                }
            },
            status: {
                type: "string",
                enum: ["active", "inactive", "suspended"],
                errorMessage: {
                    enum: "Invalid status value"
                }
            }
        }
    },

    // userUpdateResponse: {
    //     $id: 'userUpdateResponse',

    // },

    passwordChange: {
        $id: 'passwordChange',
        type: "object",
        required: ["currentPassword", "newPassword", "confirmPassword"],
        properties: {
            currentPassword: {
                type: "string",
                errorMessage: {
                    _: "Current password is required"
                }
            },
            newPassword: {
                type: "string",
                minLength: 8,
                maxLength: 128,
                pattern: "^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*])",
                not: { const: { $data: "1/currentPassword" } }, // Equivalent to Joi's invalid()
                errorMessage: {
                    minLength: "Password must be at least 8 characters long",
                    pattern: "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
                    _: "New password is required",
                    not: "New password must be different from current password"
                }
            },
            confirmPassword: {
                type: "string",
                const: { $data: "1/newPassword" }, // Equivalent to Joi's valid(Joi.ref())
                errorMessage: {
                    _: "Password confirmation is required",
                    const: "Passwords do not match"
                }
            }
        }
    },

    // passwordChangeResponse: {
    //     $id: 'passwordChangeResponse',
    // },

    passwordReset: {
        $id: 'passwordReset',
        type: "object",
        required: ["password"],
        properties: {
            password: {
                type: "string",
                minLength: 8,
                maxLength: 128,
                pattern: "^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*])",
                errorMessage: {
                    minLength: "Password must be at least 8 characters long",
                    pattern: "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
                    _: "Password is required"
                }
            }
        }
    },

    // passwordResetResponse: {
    //     $id: 'passwordResetResponse'
    // },

    userPreferences: {
        $id: 'userPreferences',
        type: "object",
        required: ["preferences"],
        properties: {
            preferences: {
                type: "object",
                properties: {
                    notifications: {
                        type: "object",
                        properties: {
                            email: { type: "boolean" },
                            sms: { type: "boolean" },
                            push: { type: "boolean" }
                        },
                        additionalProperties: false
                    },
                    language: {
                        type: "string",
                        enum: ["en", "es", "fr", "de"]
                    },
                    timezone: { type: "string" },
                    theme: {
                        type: "string",
                        enum: ["light", "dark", "auto"]
                    },
                    marketing: {
                        type: "object",
                        properties: {
                            newsletters: { type: "boolean" },
                            promotions: { type: "boolean" },
                            surveys: { type: "boolean" }
                        },
                        additionalProperties: false
                    }
                },
                additionalProperties: false
            }
        }
    },

    // userPreferencesResponse: {
    //     $id: 'userPreferencesResponse'
    // },

    login: {
        $id: 'login',
        type: "object",
        required: ["email", "password"],
        properties: {
            email: {
                type: "string",
                format: "email",
                transform: ["trim", "toLowerCase"],
                errorMessage: {
                    format: "Please provide a valid email address",
                    _: "Email is required"
                }
            },
            password: {
                type: "string",
                minLength: 8,
                errorMessage: {
                    _: "Password is required"
                }
            }
        }
    },

    loginResponse: {
        $id: 'loginResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            data: {
                type: "object",
                properties: {
                    user: {
                        type: "object",
                        properties: {
                            id: { type: "string", format: "uuid" },
                            email: { type: "string", format: "email" },
                            username: { type: "string" },
                            firstName: { type: "string" },
                            lastName: { type: "string" },
                            role: { type: "string", enum: ["user", "admin"] }, // add other roles if needed
                            status: { type: "string", enum: ["active", "inactive", "suspended"] }, // extend if needed
                            emailVerified: { type: "boolean" },
                            passwordResetExpires: { type: ["string", "null"], format: "date-time" },
                            lastLoginAt: { type: "string", format: "date-time" },
                            loginAttempts: { type: "integer" },
                            lockedUntil: { type: ["string", "null"], format: "date-time" },
                            preferences: { type: "object" },
                            metadata: { type: "object" },
                            updatedAt: { type: "string", format: "date-time" }
                        },
                        required: [
                            "id", "email", "username", "firstName", "lastName", "role",
                            "status", "emailVerified", "passwordResetExpires", "lastLoginAt",
                            "loginAttempts", "lockedUntil", "preferences", "metadata", "updatedAt"
                        ]
                    },
                    accessToken: { type: "string" },
                    refreshToken: { type: "string" },
                    expiresIn: { type: "integer" }
                },
                required: ["user", "accessToken", "refreshToken", "expiresIn"]
            }
        },
        required: ["success", "data"]
    }
    ,
    refreshToken: {
        $id: 'refreshToken',
        type: "object",
        required: ["refreshToken"],
        properties: {
            refreshToken: {
                type: "string",
                errorMessage: {
                    _: "Refresh token is required"
                }
            }
        }
    },

    getProfileResponse: {
        $id: 'getProfileResponse',
        description: 'User profile',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: {
                type: 'object',
                properties: {
                    id: { type: 'string' },
                    email: { type: 'string' },
                    username: { type: 'string' },
                    firstName: { type: 'string' },
                    lastName: { type: 'string' },
                    role: { type: 'string' },
                    status: { type: 'string' },
                    emailVerified: { type: 'boolean' },
                    createdAt: { type: 'string' },
                    completionPercentage: { type: 'number' }
                }
            }
        }
    },

    createOrder: {
        $id: 'createOrder',
        type: 'object',
        required: ['items', 'shippingAddress', 'paymentMethod'],
        properties: {
            items: {
                type: 'array',
                minItems: 1,
                items: {
                    type: 'object',
                    required: ['productId', 'name', 'price', 'quantity'],
                    properties: {
                        productId: { type: 'string', format: 'uuid' },
                        name: { type: 'string' },
                        price: { type: 'number', minimum: 0 },
                        quantity: { type: 'integer', minimum: 1 }
                    }
                }
            },
            shippingAddress: {
                type: 'object',
                required: [
                    'fullName',
                    'street',
                    'city',
                    'state',
                    'country',
                    'postalCode',
                    'phone'
                ],
                properties: {
                    fullName: { type: 'string' },
                    street: { type: 'string' },
                    city: { type: 'string' },
                    state: { type: 'string' },
                    country: { type: 'string' },
                    postalCode: { type: 'string' },
                    phone: { type: 'string' }
                }
            },
            billingAddress: {
                type: 'object',
                properties: {
                    fullName: { type: 'string' },
                    street: { type: 'string' },
                    city: { type: 'string' },
                    state: { type: 'string' },
                    country: { type: 'string' },
                    postalCode: { type: 'string' }
                },
                required: ['fullName', 'street', 'city', 'state', 'country', 'postalCode']
            },
            paymentMethod: {
                type: 'string',
                enum: ['credit_card', 'debit_card', 'paypal', 'stripe', 'cash']
            },
            notes: { type: 'string', maxLength: 500 }
        }
    },

    // File upload schemas
    fileUploadResponse: {
        $id: 'fileUploadResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: {
                type: 'object',
                properties: {
                    uploaded: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                filename: { type: 'string' },
                                key: { type: 'string' },
                                url: { type: 'string' },
                                mimetype: { type: 'string' },
                                mediaCategory: { type: 'string' },
                                status: { type: 'string' }
                            }
                        }
                    },
                    failed: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                filename: { type: 'string' },
                                error: { type: 'string' },
                                status: { type: 'string' }
                            }
                        }
                    },
                    summary: {
                        type: 'object',
                        properties: {
                            total: { type: 'number' },
                            successful: { type: 'number' },
                            failed: { type: 'number' }
                        }
                    }
                }
            },
            message: { type: 'string' }
        }
    },

    getUserFilesQuery: {
        $id: 'getUserFilesQuery',
        type: 'object',
        properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
            category: {
                type: 'string',
                enum: ['image', 'video', 'pdf', 'audio', 'docs', 'file'],
                description: 'Filter files by category'
            }
        }
    },

    getUserFilesResponse: {
        $id: 'getUserFilesResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        key: { type: 'string' },
                        filename: { type: 'string' },
                        size: { type: 'number' },
                        lastModified: { type: 'string' },
                        url: { type: 'string' }
                    }
                }
            },
            pagination: {
                type: 'object',
                properties: {
                    page: { type: 'number' },
                    limit: { type: 'number' },
                    total: { type: 'number' }
                }
            }
        }
    },

    deleteFilesRequest: {
        $id: 'deleteFilesRequest',
        type: 'object',
        required: ['keys'],
        properties: {
            keys: {
                type: 'array',
                items: {
                    type: 'object',
                    required: ['key'],
                    properties: {
                        key: {
                            type: 'string',
                            description: 'S3 file key',
                            errorMessage: {
                                _: 'File key is required'
                            }
                        }
                    }
                },
                minItems: 1,
                description: 'Array of file keys to delete',
                errorMessage: {
                    minItems: 'At least one file key is required'
                }
            }
        },
        errorMessage: {
            required: {
                keys: 'File keys are required'
            }
        }
    },

    deleteFilesResponse: {
        $id: 'deleteFilesResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            message: { type: 'string' }
        }
    }



    // refreshTokenResponse:{
    //     $id:'refreshTokenResponse'
    // }
}

module.exports = schemas;
