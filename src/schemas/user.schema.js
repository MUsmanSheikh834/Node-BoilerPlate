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
        type: 'object',
        properties: {
            name: { type: 'string' },
            displayName: { type: 'string' },
            bio: { type: 'string' },
            status: {
                type: 'string',
                enum: ['meeting', 'sick', 'vacationing', 'work from home', 'active'],
                errorMessage: {
                    enum: "Invalid status value"
                }
            },
            avatarUrl: { type: 'string' },
            avatarKey: { type: 'string' }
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

    userUpdateResponse: {
        $id: 'userUpdateResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            user: {
                type: "object",
                properties: {
                    id: { type: "string", format: "uuid" },
                    email: { type: "string", format: "email" },
                    name: { type: "string" },
                    displayName: { type: "string" },
                    avatarUrl: { type: "string" },
                    avatarKey: { type: "string" },
                    status: { type: "string", enum: ["online", "offline", "busy", "away", "meeting"] },
                    emailVerified: { type: "boolean" },
                    passwordResetExpires: { type: ["string", "null"], format: "date-time" },
                    lastLoginAt: { type: ["string", "null"], format: "date-time" },
                    loginAttempts: { type: "integer" },
                    lockedUntil: { type: ["string", "null"], format: "date-time" },
                    bio: { type: "string" },
                    createdAt: { type: "string", format: "date-time" },
                    updatedAt: { type: "string", format: "date-time" },
                    organizationId: { type: "string", format: "uuid" }
                }
            }
        }

    },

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
        required: ["workEmail"],
        properties: {
            workEmail: {
                type: "string",
                format: "email",
                transform: ["trim"],
                errorMessage: {
                    format: "Please provide a valid email address",
                    _: "Email is required"
                }
            }
        }
    },

    loginResponse: {
        $id: 'loginResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            token: { type: 'string' }

        }
    },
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

    getCurrOrgMembersResponse: {
        $id: 'getCurrOrgMembersResponse',

        type: 'object',
        properties: {
            success: { type: 'boolean' },
            page: { type: 'number' },
            total: { type: 'number' },
            members: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        id: { type: 'string', format: 'uuid' },
                        type: { type: 'string' },
                        displayName: { type: 'string' },
                        email: { type: 'string', format: 'email' },
                        avatarUrl: { type: 'string' },
                        createdAt: { type: 'string', format: 'date' },
                        bio: { type: 'string' },
                        participationDetails: {
                            type: 'object',
                            properties: {
                                joinedAt: { type: 'string', format: 'date' },
                                leftAt: { type: 'string', format: 'date' },
                                excludedJoinedAt: { type: 'string', format: 'date' },
                                excludedLeftAt: { type: 'string', format: 'date' },
                                mutedAt: { type: 'string', format: 'date' },
                                role: { type: 'string' },

                            }
                        }
                    }
                }
            }
        }
    },

    bulkCreateUser: {
        $id: 'bulkCreateUser',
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
    },

    verifyOtp: {
        $id: 'verifyOtp',
        type: 'object',
        required: ['otp'],
        properties: {
            otp: { type: 'number' }
        }
    },

    verifyOtpResponse: {
        $id: 'verifyOtpResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            accesstoken: { type: "string" },
            refreshToken: { type: "string" },
            currentUser: {
                type: "object",
                properties: {
                    id: { type: "string", format: "uuid" },
                    name: { type: ["string", "null"] },
                    email: { type: "string", format: "email" },
                    avatarUrl: { type: "string" },
                    displayName: { type: "string" },
                    bio: { type: ["string", "null"] },
                    organizationId: { type: "string", format: "uuid" }
                },
                // required: ["id", "name", "email", "displayName", "bio", "organizationId"],
                // additionalProperties: false
            }
        },
        // required: ["success", "accesstoken", "refreshToken", "currentUser"],
        // additionalProperties: false
    },

    resendOtpResponse: {
        $id: 'resendOtpResponse',
        type: "object",
        properties: {
            success: { type: "boolean" },
            message: { type: "string" }
        },
    },

    forgotPassword: {
        $id: 'forgotPassword',
        type: 'object',
        required: ['email'],
        properties: {
            email: { type: 'string', format: 'email' }
        }
    },

    resetPassword: {
        $id: 'resetPassword',
        type: 'object',
        required: ['token', 'newPassword'],
        properties: {
            token: { type: 'string' },
            newPassword: { type: 'string', minLength: 8 }
        }
    }



    // refreshTokenResponse:{
    //     $id:'refreshTokenResponse'
    // }
}

module.exports = schemas;
