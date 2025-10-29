const schemas = {
  productIdParam: {
    $id: 'productIdParam',
    type: 'object',
    required: ['productId'],
    properties: {
      productId: { type: 'string', format: 'uuid' }
    }
  },

  productCreate: {
    $id: 'productCreate',
    type: 'object',
    required: ['name', 'category', 'price', 'stock'],
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 100 },
      slug: { type: 'string' },
      description: { type: 'string', maxLength: 1000 },
      category: { type: 'string' },
      brand: { type: 'string' },
      sku: { type: 'string' },
      price: { type: 'number', minimum: 0 },
      discountPrice: { type: 'number', minimum: 0 },
      stock: { type: 'integer', minimum: 0 },
      images: {
        type: 'array',
        items: { type: 'string', format: 'uri' },
        maxItems: 10
      },
      status: {
        type: 'string',
        enum: ['active', 'inactive', 'out_of_stock', 'discontinued'],
        default: 'active'
      },
      metadata: { type: 'object' }
    }
  },

  productCreateResponse: {
    $id: 'productCreateResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          category: { type: 'string' },
          price: { type: 'number' },
          stock: { type: 'integer' }
        }
      }
    }
  },

  productUpdate: {
    $id: 'productUpdate',
    type: 'object',
    minProperties: 1,
    properties: {
      name: { type: 'string' },
      description: { type: 'string' },
      category: { type: 'string' },
      brand: { type: 'string' },
      price: { type: 'number' },
      discountPrice: { type: 'number' },
      stock: { type: 'integer' },
      status: {
        type: 'string',
        enum: ['active', 'inactive', 'out_of_stock', 'discontinued']
      },
      images: { type: 'array', items: { type: 'string', format: 'uri' } },
      metadata: { type: 'object' }
    }
  },

  productUpdateResponse: {
    $id: 'productUpdateResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      message: { type: 'string' }
    }
  },

  productDeleteResponse: {
    $id: 'productDeleteResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      message: { type: 'string' }
    }
  },

  productStockUpdate: {
    $id: 'productStockUpdate',
    type: 'object',
    required: ['quantityChange'],
    properties: {
      quantityChange: { type: 'integer' }
    }
  },

  productStockUpdateResponse: {
    $id: 'productStockUpdateResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          stock: { type: 'integer' }
        }
      }
    }
  },

  productListQuery: {
    $id: 'productListQuery',
    type: 'object',
    properties: {
      page: { type: 'string'},
      limit: { type: 'string'},
      category: { type: 'string' },
      search: { type: 'string' },
      sortBy: {
        type: 'string',
        enum: ['price', 'rating', 'createdAt', 'name']
      },
      sortOrder: { type: 'string', enum: ['asc', 'desc'] }
    }
  },

  productListResponse: {
    $id: 'productListResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string' },
            category: { type: 'string' },
            price: { type: 'number' },
            stock: { type: 'integer' },
            status: { type: 'string' }
          }
        }
      },
      pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer' }
        }
      }
    }
  },

  productDetailResponse: {
    $id: 'productDetailResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string' },
          price: { type: 'number' },
          stock: { type: 'integer' },
          images: { type: 'array', items: { type: 'string' } },
          category: { type: 'string' },
          status: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' }
        }
      }
    }
  },

  productStatisticsResponse: {
    $id: 'productStatisticsResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'object',
        properties: {
          totalProducts: { type: 'integer' },
          totalActive: { type: 'integer' },
          averagePrice: { type: 'number' }
        }
      }
    }
  },

  productExportQuery: {
    $id: 'productExportQuery',
    type: 'object',
    properties: {
      format: { type: 'string', enum: ['json', 'csv'], default: 'json' },
      category: { type: 'string' }
    }
  }
};

module.exports = schemas;
