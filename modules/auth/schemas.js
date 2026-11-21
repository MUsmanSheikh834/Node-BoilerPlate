// Auth schemas (same $ids and keys as before; they lived in src/schemas/user.schema.js, phase 5a).
// Export key == $id; keys ending in Response are serializers. userCreate / userCreateResponse stay in modules/users/schemas.js (global $refs).
const schemas = {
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
                            role: { type: "string", enum: ["user", "admin", "moderator"] },
                            status: { type: "string", enum: ["active", "inactive", "suspended"] }, // extend if needed
                            emailVerified: { type: "boolean" },
                            passwordResetExpires: { type: ["string", "null"], format: "date-time" },
                            lastLoginAt: { type: ["string", "null"], format: "date-time" },
                            loginAttempts: { type: "integer" },
                            lockedUntil: { type: ["string", "null"], format: "date-time" },
                            preferences: { type: "object" },
                            metadata: { type: "object" },
                            updatedAt: { type: "string", format: "date-time" }
                        },
                        required: [
                            "id", "email", "username", "firstName", "lastName", "role", "status"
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
    }
};

// Auth bodies validated by the auth mediator (the auth mediator loads user.schema.js, see SCHEMA_ALIASES in di/loader.js)
schemas.forgotPassword = {
    $id: 'forgotPassword',
    type: "object",
    required: ["email"],
    properties: {
        email: {
            type: "string",
            format: "email",
            transform: ["trim", "toLowerCase"],
            errorMessage: {
                format: "Please provide a valid email address",
                _: "Email is required"
            }
        }
    }
};

schemas.resetPassword = {
    $id: 'resetPassword',
    type: "object",
    required: ["token", "newPassword"],
    properties: {
        token: { type: "string", minLength: 1, errorMessage: { _: "Reset token is required" } },
        newPassword: {
            type: "string",
            minLength: 8,
            maxLength: 128,
            errorMessage: { minLength: "Password must be at least 8 characters long", _: "New password is required" }
        }
    }
};

module.exports = schemas;
