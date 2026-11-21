// LEGACY: Joi schemas, not loaded anywhere. The live schemas are the ajv JSON Schemas in src/schemas/*.schema.js. Kept for reference.
const Joi = require('joi');

const schemas = {
  orderCreate: Joi.object({
    items: Joi.array()
      .items(
        Joi.object({
          productId: Joi.string()
            .uuid()
            .required()
            .messages({
              'string.guid': 'Product ID must be a valid UUID',
              'any.required': 'Product ID is required'
            }),
          
          name: Joi.string()
            .required()
            .messages({
              'any.required': 'Product name is required'
            }),
          
          price: Joi.number()
            .positive()
            .precision(2)
            .required()
            .messages({
              'number.positive': 'Price must be a positive number',
              'any.required': 'Price is required'
            }),
          
          quantity: Joi.number()
            .integer()
            .min(1)
            .required()
            .messages({
              'number.min': 'Quantity must be at least 1',
              'any.required': 'Quantity is required'
            }),
          
          attributes: Joi.object({
            size: Joi.string(),
            color: Joi.string(),
            variant: Joi.string()
          }).optional()
        })
      )
      .min(1)
      .required()
      .messages({
        'array.min': 'Order must contain at least one item',
        'any.required': 'Order items are required'
      }),
    
    shippingAddress: Joi.object({
      fullName: Joi.string().required(),
      street: Joi.string().required(),
      city: Joi.string().required(),
      state: Joi.string().required(),
      country: Joi.string().required(),
      postalCode: Joi.string().required(),
      phone: Joi.string()
        .pattern(/^\+?[1-9]\d{1,14}$/)
        .required()
        .messages({
          'string.pattern.base': 'Please provide a valid phone number'
        })
    }).required()
      .messages({
        'any.required': 'Shipping address is required'
      }),
    
    billingAddress: Joi.object({
      fullName: Joi.string().required(),
      street: Joi.string().required(),
      city: Joi.string().required(),
      state: Joi.string().required(),
      country: Joi.string().required(),
      postalCode: Joi.string().required(),
      phone: Joi.string()
        .pattern(/^\+?[1-9]\d{1,14}$/)
        .optional()
    }).optional(),
    
    paymentMethod: Joi.string()
      .valid('credit_card', 'debit_card', 'paypal', 'stripe', 'cash')
      .required()
      .messages({
        'any.required': 'Payment method is required',
        'any.only': 'Invalid payment method'
      }),
    
    shipping: Joi.number()
      .min(0)
      .precision(2)
      .default(0),
    
    discount: Joi.number()
      .min(0)
      .precision(2)
      .default(0),
    
    couponCode: Joi.string()
      .uppercase()
      .optional(),
    
    notes: Joi.string()
      .max(500)
      .optional()
      .messages({
        'string.max': 'Notes cannot exceed 500 characters'
      })
  }),

  payment: Joi.object({
    paymentMethod: Joi.string()
      .valid('credit_card', 'debit_card', 'paypal', 'stripe')
      .required(),
    
    // Credit/Debit Card
    cardNumber: Joi.when('paymentMethod', {
      is: Joi.string().valid('credit_card', 'debit_card'),
      then: Joi.string()
        .creditCard()
        .required()
        .messages({
          'string.creditCard': 'Invalid card number',
          'any.required': 'Card number is required'
        })
    }),
    
    cardholderName: Joi.when('paymentMethod', {
      is: Joi.string().valid('credit_card', 'debit_card'),
      then: Joi.string()
        .required()
        .messages({
          'any.required': 'Cardholder name is required'
        })
    }),
    
    expiryMonth: Joi.when('paymentMethod', {
      is: Joi.string().valid('credit_card', 'debit_card'),
      then: Joi.number()
        .integer()
        .min(1)
        .max(12)
        .required()
        .messages({
          'number.min': 'Invalid expiry month',
          'number.max': 'Invalid expiry month',
          'any.required': 'Expiry month is required'
        })
    }),
    
    expiryYear: Joi.when('paymentMethod', {
      is: Joi.string().valid('credit_card', 'debit_card'),
      then: Joi.number()
        .integer()
        .min(new Date().getFullYear())
        .max(new Date().getFullYear() + 20)
        .required()
        .messages({
          'number.min': 'Card has expired',
          'any.required': 'Expiry year is required'
        })
    }),
    
    cvv: Joi.when('paymentMethod', {
      is: Joi.string().valid('credit_card', 'debit_card'),
      then: Joi.string()
        .pattern(/^[0-9]{3,4}$/)
        .required()
        .messages({
          'string.pattern.base': 'Invalid CVV',
          'any.required': 'CVV is required'
        })
    }),
    
    // PayPal
    paypalEmail: Joi.when('paymentMethod', {
      is: 'paypal',
      then: Joi.string()
        .email()
        .required()
        .messages({
          'string.email': 'Invalid PayPal email',
          'any.required': 'PayPal email is required'
        })
    }),
    
    // Stripe
    stripeToken: Joi.when('paymentMethod', {
      is: 'stripe',
      then: Joi.string()
        .required()
        .messages({
          'any.required': 'Stripe token is required'
        })
    })
  }),

  orderUpdate: Joi.object({
    status: Joi.string()
      .valid('confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded')
      .messages({
        'any.only': 'Invalid order status'
      }),
    
    trackingNumber: Joi.string()
      .when('status', {
        is: 'shipped',
        then: Joi.required()
      }),
    
    carrier: Joi.string()
      .when('status', {
        is: 'shipped',
        then: Joi.required()
      }),
    
    notes: Joi.string()
      .max(500)
      .optional()
  }).min(1),

  orderQuery: Joi.object({
    page: Joi.number()
      .integer()
      .min(1)
      .default(1),
    
    limit: Joi.number()
      .integer()
      .min(1)
      .max(100)
      .default(20),
    
    status: Joi.string()
      .valid('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded')
      .optional(),
    
    startDate: Joi.date()
      .iso()
      .optional(),
    
    endDate: Joi.date()
      .iso()
      .greater(Joi.ref('startDate'))
      .optional()
      .messages({
        'date.greater': 'End date must be after start date'
      }),
    
    sortBy: Joi.string()
      .valid('createdAt', 'total', 'status')
      .default('createdAt'),
    
    sortOrder: Joi.string()
      .valid('asc', 'desc')
      .default('desc')
  })
};

module.exports = schemas;