const { DataTypes } = require('sequelize');
// const { masterDb } = require('../config/database.config');

const defineOrderModel = (masterDb) => {
  const Order = masterDb.define('Order', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    orderNumber: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'users',
        key: 'id'
      }
    },
    status: {
      type: DataTypes.ENUM(
        'pending',
        'confirmed',
        'processing',
        'shipped',
        'delivered',
        'cancelled',
        'returned',
        'refunded'
      ),
      defaultValue: 'pending'
    },
    items: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: []
    },
    subtotal: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0
    },
    tax: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0
    },
    shipping: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0
    },
    discount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0
    },
    total: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0
    },
    currency: {
      type: DataTypes.STRING(3),
      defaultValue: 'USD'
    },
    paymentMethod: {
      type: DataTypes.ENUM('credit_card', 'debit_card', 'paypal', 'stripe', 'cash'),
      allowNull: true
    },
    paymentStatus: {
      type: DataTypes.ENUM('pending', 'paid', 'failed', 'refunded'),
      defaultValue: 'pending'
    },
    shippingAddress: {
      type: DataTypes.JSON,
      allowNull: false
    },
    billingAddress: {
      type: DataTypes.JSON,
      allowNull: false
    },
    trackingNumber: {
      type: DataTypes.STRING,
      allowNull: true
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    metadata: {
      type: DataTypes.JSON,
      defaultValue: {}
    },
    processedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    shippedAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    deliveredAt: {
      type: DataTypes.DATE,
      allowNull: true
    },
    cancelledAt: {
      type: DataTypes.DATE,
      allowNull: true
    }
  }, {
    tableName: 'orders',
    timestamps: true,
    paranoid: true,
    indexes: [
      {
        fields: ['orderNumber']
      },
      {
        fields: ['userId']
      },
      {
        fields: ['status']
      },
      {
        fields: ['createdAt']
      }
    ],
    hooks: {
      beforeCreate: (order) => {
        if (!order.orderNumber) {
          order.orderNumber = generateOrderNumber();
        }
        order.total = calculateTotal(order);
      },
      beforeUpdate: (order) => {
        if (order.changed(['subtotal', 'tax', 'shipping', 'discount'])) {
          order.total = calculateTotal(order);
        }
      }
    }
  });

  // Helper functions
  function generateOrderNumber() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `ORD-${year}${month}${day}-${random}`;
  }

  function calculateTotal(order) {
    const subtotal = parseFloat(order.subtotal) || 0;
    const tax = parseFloat(order.tax) || 0;
    const shipping = parseFloat(order.shipping) || 0;
    const discount = parseFloat(order.discount) || 0;
    return (subtotal + tax + shipping - discount).toFixed(2);
  }

  // Instance methods
  Order.prototype.canBeCancelled = function() {
    return ['pending', 'confirmed'].includes(this.status);
  };

  Order.prototype.canBeRefunded = function() {
    // Eligibility is driven by the payment status; a pending/refunded order was never paid or is already refunded
    return this.paymentStatus === 'paid' &&
           ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'].includes(this.status);
  };

  Order.prototype.updateStatus = async function(newStatus, metadata = {}, options = {}) {
    const statusTimestamps = {
      'confirmed': 'processedAt',
      'shipped': 'shippedAt',
      'delivered': 'deliveredAt',
      'cancelled': 'cancelledAt'
    };

    const updates = { status: newStatus };
    
    if (statusTimestamps[newStatus]) {
      updates[statusTimestamps[newStatus]] = new Date();
    }

    if (metadata) {
      updates.metadata = { ...this.metadata, ...metadata };
    }

    return this.update(updates, options);
  };

  // Class methods
  Order.findByOrderNumber = async function(orderNumber) {
    return this.findOne({ where: { orderNumber } });
  };

  Order.findByUser = async function(userId) {
    return this.findAll({ 
      where: { userId },
      order: [['createdAt', 'DESC']]
    });
  };

  Order.findPending = async function() {
    return this.findAll({ where: { status: 'pending' } });
  };

  Order.getStatistics = async function(startDate, endDate) {
    const { Op } = require('sequelize');
    
    return this.findAll({
      attributes: [
        [masterDb.fn('COUNT', masterDb.col('id')), 'totalOrders'],
        [masterDb.fn('SUM', masterDb.col('total')), 'totalRevenue'],
        [masterDb.fn('AVG', masterDb.col('total')), 'averageOrderValue'],
        'status'
      ],
      where: {
        createdAt: {
          [Op.between]: [startDate, endDate]
        }
      },
      group: ['status'],
      raw: true
    });
  };

  return Order;
};

// Run by models/index.js once every model is defined
defineOrderModel.associate = (models) => {
  models.User.hasMany(models.Order, { foreignKey: 'userId', as: 'orders' });
  models.Order.belongsTo(models.User, { foreignKey: 'userId', as: 'user' });
};
defineOrderModel.dependsOn = ['User'];

module.exports = defineOrderModel;