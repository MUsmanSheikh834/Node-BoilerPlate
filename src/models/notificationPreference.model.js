const { DataTypes } = require('sequelize');

// type / channel '*' means "any". The ('*', '*') row also holds quiet hours (HH:MM in `timezone`).
const defineNotificationPreferenceModel = (masterDb) => {
  const NotificationPreference = masterDb.define('NotificationPreference', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    userId: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' } },
    type: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '*' },
    channel: { type: DataTypes.STRING(20), allowNull: false, defaultValue: '*' },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    quietStart: { type: DataTypes.STRING(5), allowNull: true },
    quietEnd: { type: DataTypes.STRING(5), allowNull: true },
    timezone: { type: DataTypes.STRING(64), allowNull: true }
  }, {
    tableName: 'notification_preferences',
    timestamps: true,
    indexes: [
      { name: 'notification_preferences_user_type_channel', unique: true, fields: ['userId', 'type', 'channel'] }
    ]
  });

  return NotificationPreference;
};

defineNotificationPreferenceModel.associate = (models) => {
  models.User.hasMany(models.NotificationPreference, { foreignKey: 'userId', as: 'notificationPreferences', onDelete: 'CASCADE' });
};
defineNotificationPreferenceModel.dependsOn = ['User'];

module.exports = defineNotificationPreferenceModel;
