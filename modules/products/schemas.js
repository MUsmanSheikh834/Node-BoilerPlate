// Discovered by core/discovery/discovery.js. Keys must be unique across all schema files and equal their $id.
// Keys ending in "Response" become response serializers; all others become request validators.
const itemProperties = {
    id: { type: 'string' },
    name: { type: 'string' },
    sku: { type: 'string' },
    price: { type: 'number' },
    currency: { type: 'string' },
    active: { type: 'boolean' },
    stock: { type: ['integer', 'null'] },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' }
};

const schemas = {
    productCreate: {
        $id: 'productCreate',
        type: 'object',
        required: ['name', 'sku', 'price'],
        additionalProperties: false,
        properties: {
            name: { type: 'string', minLength: 1, maxLength: 255 },
            sku: { type: 'string', minLength: 1, maxLength: 100 },
            price: { type: 'number', minimum: 0.01, maximum: 99999999.99, multipleOf: 0.01 },
            currency: { type: 'string', pattern: '^[A-Z]{3}$', default: 'USD' },
            active: { type: 'boolean', default: true },
            stock: { type: ['integer', 'null'], minimum: 0, description: 'null = stock not tracked' }
        }
    },

    productUpdate: {
        $id: 'productUpdate',
        type: 'object',
        minProperties: 1,
        additionalProperties: false,
        properties: {
            name: { type: 'string', minLength: 1, maxLength: 255 },
            sku: { type: 'string', minLength: 1, maxLength: 100 },
            price: { type: 'number', minimum: 0.01, maximum: 99999999.99, multipleOf: 0.01 },
            currency: { type: 'string', pattern: '^[A-Z]{3}$' },
            active: { type: 'boolean' },
            stock: { type: ['integer', 'null'], minimum: 0, description: 'null = stock not tracked' }
        }
    },

    productResponse: {
        $id: 'productResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'object', properties: itemProperties }
        }
    },

    productListResponse: {
        $id: 'productListResponse',
        type: 'object',
        properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: { type: 'object', properties: itemProperties } },
            pagination: {
                type: 'object',
                properties: {
                    page: { type: 'integer' },
                    limit: { type: 'integer' },
                    total: { type: 'integer' },
                    totalPages: { type: 'integer' }
                }
            }
        }
    }
};

module.exports = schemas;
