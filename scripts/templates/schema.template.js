const schemas = {
  {{entityName}}Create: {
    $id: '{{entityName}}Create',
    type: 'object',
    required: [], // Add required fields here
    properties: {
      // Add your custom fields here
      // Example:
      // name: {
      //   type: 'string',
      //   minLength: 2,
      //   maxLength: 100,
      //   transform: ['trim'],
      //   errorMessage: {
      //     minLength: 'Name must be at least 2 characters long',
      //     maxLength: 'Name cannot exceed 100 characters',
      //     _: 'Name is required'
      //   }
      // },
      status: {
        type: 'string',
        enum: ['active', 'inactive'],
        default: 'active'
      }
    },
    additionalProperties: false
  },

  {{entityName}}Update: {
    $id: '{{entityName}}Update',
    type: 'object',
    properties: {
      // Add your custom fields here (same as create but not required)
      status: {
        type: 'string',
        enum: ['active', 'inactive']
      }
    },
    additionalProperties: false
  },

  {{entityName}}Response: {
    $id: '{{entityName}}Response',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          // Add your custom fields here
          status: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' }
        }
      },
      message: { type: 'string' }
    }
  },

  {{entityName}}ListResponse: {
    $id: '{{entityName}}ListResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            // Add your custom fields here
            status: { type: 'string' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' }
          }
        }
      },
      pagination: {
        type: 'object',
        properties: {
          total: { type: 'integer' },
          page: { type: 'integer' },
          limit: { type: 'integer' },
          totalPages: { type: 'integer' }
        }
      }
    }
  }
};

module.exports = schemas;
