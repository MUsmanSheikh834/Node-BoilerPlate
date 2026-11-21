const fastJson = require('fast-json-stringify');
const schema = {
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
},}

for (const [_key,value] of Object.entries(schema)){
    const {$id: _$id, ...other} = value;
    console.log(fastJson(other))
}

console.log(fastJson)