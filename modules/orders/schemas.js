const schemas = {
    orderCreate: {
        $id: 'orderCreate',
        type: "object",
        required: ["items", "shippingAddress", "paymentMethod"],
        properties: {
            items: {
                type: "array",
                minItems: 1,
                items: {
                    type: "object",
                    // LEGACY: required was ["productId", "name", "price", "quantity"]; name and price are now resolved server-side
                    required: ["productId", "quantity"],
                    properties: {
                        productId: {
                            type: "string",
                            format: "uuid",
                            errorMessage: {
                                format: "Product ID must be a valid UUID",
                                _: "Product ID is required"
                            }
                        },
                        name: {
                            description: "LEGACY: ignored. The server uses the catalog name of productId.",
                            type: "string",
                            errorMessage: {
                                _: "Product name is required"
                            }
                        },
                        // LEGACY/ignored: the price is always taken from the product catalog; kept optional for backward compatibility
                        // LEGACY (resolved: prices now come from the products catalog in order.service): SECURITY: client-supplied price is only bounded here; it must come from a product catalog server-side
                        price: {
                            description: "LEGACY: ignored. The server uses the catalog price of productId.",
                            type: "number",
                            minimum: 0.01,  // Changed from minimum:0 + exclusiveMinimum
                            multipleOf: 0.01,
                            errorMessage: {
                                minimum: "Price must be a positive number",
                                _: "Price is required"
                            }
                        },
                        quantity: {
                            type: "integer",
                            minimum: 1,
                            errorMessage: {
                                minimum: "Quantity must be at least 1",
                                _: "Quantity is required"
                            }
                        },
                        attributes: {
                            type: "object",
                            properties: {
                                size: { type: "string" },
                                color: { type: "string" },
                                variant: { type: "string" }
                            },
                            additionalProperties: false
                        }
                    },
                    additionalProperties: false
                },
                errorMessage: {
                    minItems: "Order must contain at least one item",
                    _: "Order items are required"
                }
            },
            shippingAddress: {
                type: "object",
                required: ["fullName", "street", "city", "state", "country", "postalCode", "phone"],
                properties: {
                    fullName: { type: "string" },
                    street: { type: "string" },
                    city: { type: "string" },
                    state: { type: "string" },
                    country: { type: "string" },
                    postalCode: { type: "string" },
                    phone: {
                        type: "string",
                        pattern: "^\\+?[1-9]\\d{1,14}$",
                        errorMessage: {
                            pattern: "Please provide a valid phone number"
                        }
                    }
                },
                additionalProperties: false,
                errorMessage: {
                    _: "Shipping address is required"
                }
            },
            billingAddress: {
                type: "object",
                properties: {
                    fullName: { type: "string" },
                    street: { type: "string" },
                    city: { type: "string" },
                    state: { type: "string" },
                    country: { type: "string" },
                    postalCode: { type: "string" },
                    phone: {
                        type: "string",
                        pattern: "^\\+?[1-9]\\d{1,14}$"
                    }
                },
                additionalProperties: false
            },
            paymentMethod: {
                type: "string",
                enum: ["credit_card", "debit_card", "paypal", "stripe", "cash"],
                errorMessage: {
                    enum: "Invalid payment method",
                    _: "Payment method is required"
                }
            },
            shipping: {
                type: "number",
                minimum: 0,
                multipleOf: 0.01,
                default: 0
            },
            discount: {
                type: "number",
                minimum: 0,
                multipleOf: 0.01,
                default: 0
            },
            couponCode: {
                type: "string",
                transform: ["toUpperCase"]
            },
            notes: {
                type: "string",
                maxLength: 500,
                errorMessage: {
                    maxLength: "Notes cannot exceed 500 characters"
                }
            }
        },
        additionalProperties: false
    },

    // orderCreateResponse: {
    //     $id: 'orderCreateResponse',

    // },

    payment: {
        $id: 'payment',
        type: "object",
        required: ["paymentMethod"],
        properties: {
            paymentMethod: {
                type: "string",
                enum: ["credit_card", "debit_card", "paypal", "stripe", "cash"],
                errorMessage: {
                    _: "Payment method is required"
                }
            }
        },
        allOf: [
            {
                if: {
                    properties: {
                        paymentMethod: { const: "credit_card" }
                    },
                    required: ["paymentMethod"]
                },
                then: {
                    required: ["cardNumber", "cardholderName", "expiryMonth", "expiryYear", "cvv"],
                    properties: {
                        cardNumber: {
                            type: "string",
                            pattern: "^(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13}|6(?:011|5[0-9][0-9])[0-9]{12})$",
                            errorMessage: {
                                pattern: "Invalid card number",
                                _: "Card number is required"
                            }
                        },
                        cardholderName: {
                            type: "string",
                            errorMessage: {
                                _: "Cardholder name is required"
                            }
                        },
                        expiryMonth: {
                            type: "integer",
                            minimum: 1,
                            maximum: 12,
                            errorMessage: {
                                minimum: "Invalid expiry month",
                                maximum: "Invalid expiry month",
                                _: "Expiry month is required"
                            }
                        },
                        expiryYear: {
                            type: "integer",
                            minimum: new Date().getFullYear(),
                            maximum: new Date().getFullYear() + 20,
                            errorMessage: {
                                minimum: "Card has expired",
                                _: "Expiry year is required"
                            }
                        },
                        cvv: {
                            type: "string",
                            pattern: "^[0-9]{3,4}$",
                            errorMessage: {
                                pattern: "Invalid CVV",
                                _: "CVV is required"
                            }
                        }
                    }
                }
            },
            {
                if: {
                    properties: {
                        paymentMethod: { const: "debit_card" }
                    },
                    required: ["paymentMethod"]
                },
                then: {
                    required: ["cardNumber", "cardholderName", "expiryMonth", "expiryYear", "cvv"],
                    properties: {
                        cardNumber: {
                            type: "string",
                            pattern: "^(?:4[0-9]{12}(?:[0-9]{3})?|[25][1-7][0-9]{14}|6(?:011|5[0-9][0-9])[0-9]{12}|3[47][0-9]{13}|3(?:0[0-5]|[68][0-9])[0-9]{11}|(?:2131|1800|35\\d{3})\\d{11})$",
                            errorMessage: {
                                pattern: "Invalid card number",
                                _: "Card number is required"
                            }
                        },
                        cardholderName: {
                            type: "string",
                            errorMessage: {
                                _: "Cardholder name is required"
                            }
                        },
                        expiryMonth: {
                            type: "integer",
                            minimum: 1,
                            maximum: 12,
                            errorMessage: {
                                minimum: "Invalid expiry month",
                                maximum: "Invalid expiry month",
                                _: "Expiry month is required"
                            }
                        },
                        expiryYear: {
                            type: "integer",
                            minimum: new Date().getFullYear(),
                            maximum: new Date().getFullYear() + 20,
                            errorMessage: {
                                minimum: "Card has expired",
                                _: "Expiry year is required"
                            }
                        },
                        cvv: {
                            type: "string",
                            pattern: "^[0-9]{3,4}$",
                            errorMessage: {
                                pattern: "Invalid CVV",
                                _: "CVV is required"
                            }
                        }
                    }
                }
            },
            {
                if: {
                    properties: {
                        paymentMethod: { const: "paypal" }
                    },
                    required: ["paymentMethod"]
                },
                then: {
                    required: ["paypalEmail"],
                    properties: {
                        paypalEmail: {
                            type: "string",
                            format: "email",
                            errorMessage: {
                                format: "Invalid PayPal email",
                                _: "PayPal email is required"
                            }
                        }
                    }
                }
            },
            {
                if: {
                    properties: {
                        paymentMethod: { const: "stripe" }
                    },
                    required: ["paymentMethod"]
                },
                then: {
                    required: ["stripeToken"],
                    properties: {
                        stripeToken: {
                            type: "string",
                            errorMessage: {
                                _: "Stripe token is required"
                            }
                        }
                    }
                }
            }
        ]
    },

    // paymentResponse: {
    //     $id: 'paymentResponse'
    // },

    orderUpdate: {
        $id: 'orderUpdate',
        type: "object",
        minProperties: 1,
        properties: {
            status: {
                type: "string",
                enum: ["confirmed", "processing", "shipped", "delivered", "cancelled", "returned", "refunded"],
                errorMessage: {
                    enum: "Invalid order status"
                }
            },
            trackingNumber: {
                type: "string"
            },
            carrier: {
                type: "string"
            },
            notes: {
                type: "string",
                maxLength: 500,
                errorMessage: {
                    maxLength: "Notes cannot exceed 500 characters"
                }
            }
        },
        allOf: [
            {
                if: {
                    properties: {
                        status: { const: "shipped" }
                    },
                    required: ["status"]
                },
                then: {
                    required: ["trackingNumber", "carrier"],
                    errorMessage: {
                        required: {
                            trackingNumber: "Tracking number is required when status is shipped",
                            carrier: "Carrier is required when status is shipped"
                        }
                    }
                }
            }
        ]
    },

    // orderUpdateResponse: {
    //     $id: 'orderUpdateResponse'
    // },

    orderQuery: {
        $id: 'orderQuery',
        type: "object",
        properties: {
            page: {
                type: "integer",
                minimum: 1,
                default: 1
            },
            limit: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20
            },
            status: {
                type: "string",
                enum: ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned", "refunded"]
            },
            startDate: {
                type: "string",
                format: "date-time"
            },
            endDate: {
                type: "string",
                format: "date-time",
                formatMinimum: { $data: "1/startDate" },
                errorMessage: {
                    format: "End date must be a valid ISO 8601 date",
                    formatMinimum: "End date must be after start date"
                }
            },
            sortBy: {
                type: "string",
                enum: ["createdAt", "total", "status", "updatedAt"],
                default: "createdAt"
            },
            sortOrder: {
                type: "string",
                enum: ["asc", "desc"],
                default: "desc"
            }
        },
        additionalProperties: false

    },

    // orderQueryResponse: {
    //     $id: 'orderQueryResponse'
    // }

}

module.exports = schemas;




