const { DataTypes } = require('sequelize');

const define{{EntityName}}Model = (masterDb) => {
  const {{EntityName}} = masterDb.define('{{EntityName}}', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    status: {
      type: DataTypes.ENUM('active', 'inactive'),
      defaultValue: 'active'
    }
  }, {
    tableName: '{{tableName}}',
    timestamps: true,
    paranoid: true,
    indexes: [
      {
        fields: ['status']
      },
      {
        fields: ['createdAt']
      }
    ]
  });
  return {{EntityName}};
};

module.exports = define{{EntityName}}Model;
