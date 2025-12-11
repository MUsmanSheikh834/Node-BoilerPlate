const { DataTypes } = require('sequelize');

const define{{EntityName}}Model = (masterDb) => {
  const {{EntityName}} = masterDb.define('{{EntityName}}', {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    {{#fields}}
    {{fieldName}}: {
      type: DataTypes.{{fieldType}},
      {{#allowNull}}allowNull: {{allowNull}},{{/allowNull}}
      {{#unique}}unique: {{unique}},{{/unique}}
      {{#defaultValue}}defaultValue: {{defaultValue}},{{/defaultValue}}
      {{#references}}
      references: {
        model: '{{references.model}}',
        key: '{{references.key}}'
      },
      {{/references}}
      {{#validate}}
      validate: {
        {{#validate.isEmail}}isEmail: true,{{/validate.isEmail}}
        {{#validate.len}}len: [{{validate.len.0}}, {{validate.len.1}}],{{/validate.len}}
        {{#validate.min}}min: {{validate.min}},{{/validate.min}}
        {{#validate.max}}max: {{validate.max}}{{/validate.max}}
      }
      {{/validate}}
    },
    {{/fields}}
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
