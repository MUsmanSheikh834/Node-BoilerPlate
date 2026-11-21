const { DataTypes } = require('sequelize');

// Discovered by core/discovery/discovery.js: export (sequelize) => Model, plus optional associate / dependsOn.
const defineProductModel = (sequelize) => {
  const Product = sequelize.define('Product', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    sku: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    price: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      validate: { min: 0 }
    },
    currency: {
      type: DataTypes.STRING(3),
      allowNull: false,
      defaultValue: 'USD'
    },
    active: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },
    // null = stock is not tracked; a number is decremented when orders are placed
    stock: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: { min: 0 }
    }
  }, {
    tableName: 'products',
    timestamps: true,
    indexes: [{ fields: ['active'] }]
  });

  return Product;
};

module.exports = defineProductModel;
