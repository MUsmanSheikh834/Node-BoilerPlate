const { DataTypes } = require('sequelize');

const defineNotificationDeliveryModel = (masterDb) => {
  const NotificationDelivery = masterDb.define('NotificationDelivery', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    notificationId: { type: DataTypes.UUID, allowNull: false, references: { model: 'notifications', key: 'id' } },
    channel: { type: DataTypes.STRING(20), allowNull: false },
    status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'pending', validate: { isIn: [['pending', 'sent', 'failed', 'skipped']] } },
    attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    lastError: { type: DataTypes.TEXT, allowNull: true },
    providerMessageId: { type: DataTypes.STRING, allowNull: true },
    nextAttemptAt: { type: DataTypes.DATE, allowNull: true },
    sentAt: { type: DataTypes.DATE, allowNull: true },
    // Set when this delivery is the fallback for another channel that failed permanently
    fallbackFor: { type: DataTypes.STRING(20), allowNull: true }
  }, {
    tableName: 'notification_deliveries',
    timestamps: true,
    indexes: [
      { name: 'notification_deliveries_notification_channel', unique: true, fields: ['notificationId', 'channel'] },
      { name: 'notification_deliveries_due', fields: ['status', 'nextAttemptAt'] }
    ]
  });

  return NotificationDelivery;
};

defineNotificationDeliveryModel.associate = (models) => {
  models.Notification.hasMany(models.NotificationDelivery, { foreignKey: 'notificationId', as: 'deliveries', onDelete: 'CASCADE' });
  models.NotificationDelivery.belongsTo(models.Notification, { foreignKey: 'notificationId', as: 'notification' });
};
defineNotificationDeliveryModel.dependsOn = ['Notification'];

module.exports = defineNotificationDeliveryModel;
