const { DataTypes } = require('sequelize');

// Push tokens (FCM) per user; read by the push channel.
const defineNotificationDeviceModel = (masterDb) => {
  const NotificationDevice = masterDb.define('NotificationDevice', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    userId: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' } },
    token: { type: DataTypes.STRING(512), allowNull: false },
    platform: { type: DataTypes.STRING(20), allowNull: true }
  }, {
    tableName: 'notification_devices',
    timestamps: true,
    indexes: [
      { name: 'notification_devices_token', unique: true, fields: ['token'] },
      { name: 'notification_devices_user_id', fields: ['userId'] }
    ]
  });

  return NotificationDevice;
};

defineNotificationDeviceModel.associate = (models) => {
  models.User.hasMany(models.NotificationDevice, { foreignKey: 'userId', as: 'notificationDevices', onDelete: 'CASCADE' });
};
defineNotificationDeviceModel.dependsOn = ['User'];

module.exports = defineNotificationDeviceModel;
