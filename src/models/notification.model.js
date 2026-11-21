const { DataTypes } = require('sequelize');

const defineNotificationModel = (masterDb) => {
  const Notification = masterDb.define('Notification', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    userId: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' } },
    tenantId: { type: DataTypes.STRING, allowNull: true },
    type: { type: DataTypes.STRING(100), allowNull: false },
    title: { type: DataTypes.STRING, allowNull: false },
    body: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
    data: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
    priority: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'normal', validate: { isIn: [['low', 'normal', 'high', 'urgent']] } },
    readAt: { type: DataTypes.DATE, allowNull: true }
  }, {
    tableName: 'notifications',
    timestamps: true,
    indexes: [
      { name: 'notifications_user_unread', fields: ['userId', 'readAt', 'createdAt'] },
      { name: 'notifications_tenant_id', fields: ['tenantId'] },
      { name: 'notifications_type_created', fields: ['type', 'createdAt'] }
    ]
  });

  return Notification;
};

defineNotificationModel.associate = (models) => {
  models.User.hasMany(models.Notification, { foreignKey: 'userId', as: 'notifications', onDelete: 'CASCADE' });
  models.Notification.belongsTo(models.User, { foreignKey: 'userId', as: 'user' });
};
defineNotificationModel.dependsOn = ['User'];

module.exports = defineNotificationModel;
