const { DataTypes } = require('sequelize');

const defineProductModel = (masterDb) => {
  const Product = masterDb.define('Product', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    slug: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    category: {
      type: DataTypes.STRING,
      allowNull: false
    },
    brand: {
      type: DataTypes.STRING,
      allowNull: true
    },
    sku: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true
    },
    price: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      validate: { min: 0 }
    },
    discountPrice: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
      validate: { min: 0 }
    },
    stock: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    images: {
      type: DataTypes.JSON,
      allowNull: true,
      defaultValue: []
    },
    rating: {
      type: DataTypes.DECIMAL(2, 1),
      defaultValue: 0.0,
      validate: { min: 0, max: 5 }
    },
    status: {
      type: DataTypes.ENUM('active', 'inactive', 'out_of_stock', 'discontinued'),
      defaultValue: 'active'
    },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id'
      }
    },
    metadata: {
      type: DataTypes.JSON,
      defaultValue: {}
    }
  }, {
    tableName: 'products',
    timestamps: true,
    paranoid: true,
    indexes: [
      { fields: ['name'] },
      { fields: ['category'] },
      { fields: ['status'] },
      { fields: ['createdAt'] }
    ],
    hooks: {
      beforeValidate: (product) => {
        if (!product.slug && product.name) {
          product.slug = product.name.toLowerCase().replace(/\s+/g, '-');
        }
      }
    }
  });

  // Instance methods
  Product.prototype.isAvailable = function () {
    return this.stock > 0 && this.status === 'active';
  };

  Product.prototype.applyDiscount = function (percentage) {
    const discount = (this.price * (percentage / 100)).toFixed(2);
    this.discountPrice = (this.price - discount).toFixed(2);
    return this.save();
  };

  // Class methods
  Product.findActive = async function () {
    return this.findAll({ where: { status: 'active' } });
  };

  Product.findByCategory = async function (category) {
    return this.findAll({ where: { category } });
  };

  Product.findLowStock = async function (threshold = 5) {
    return this.findAll({ where: { stock: { [masterDb.Sequelize.Op.lte]: threshold } } });
  };

  return Product;
};

module.exports = defineProductModel;
