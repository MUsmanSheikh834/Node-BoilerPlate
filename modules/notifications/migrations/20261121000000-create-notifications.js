'use strict';

// Mirrors src/models/notification{,Delivery,Preference,Device}.model.js
module.exports = {
  async up(queryInterface, Sequelize) {
    const id = { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true, allowNull: false };
    const user = { type: Sequelize.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' };
    const stamps = {
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false }
    };

    await queryInterface.createTable('notifications', {
      id,
      userId: { ...user },
      tenantId: { type: Sequelize.STRING, allowNull: true },
      type: { type: Sequelize.STRING(100), allowNull: false },
      title: { type: Sequelize.STRING, allowNull: false },
      body: { type: Sequelize.TEXT, allowNull: false, defaultValue: '' },
      data: { type: Sequelize.JSON, allowNull: false, defaultValue: {} },
      priority: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'normal' },
      readAt: { type: Sequelize.DATE, allowNull: true },
      ...stamps
    });
    await queryInterface.addIndex('notifications', ['userId', 'readAt', 'createdAt'], { name: 'notifications_user_unread' });
    await queryInterface.addIndex('notifications', ['tenantId'], { name: 'notifications_tenant_id' });
    await queryInterface.addIndex('notifications', ['type', 'createdAt'], { name: 'notifications_type_created' });

    await queryInterface.createTable('notification_deliveries', {
      id,
      notificationId: { type: Sequelize.UUID, allowNull: false, references: { model: 'notifications', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'CASCADE' },
      channel: { type: Sequelize.STRING(20), allowNull: false },
      status: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'pending' },
      attempts: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      lastError: { type: Sequelize.TEXT, allowNull: true },
      providerMessageId: { type: Sequelize.STRING, allowNull: true },
      nextAttemptAt: { type: Sequelize.DATE, allowNull: true },
      sentAt: { type: Sequelize.DATE, allowNull: true },
      fallbackFor: { type: Sequelize.STRING(20), allowNull: true },
      ...stamps
    });
    await queryInterface.addIndex('notification_deliveries', ['notificationId', 'channel'], { name: 'notification_deliveries_notification_channel', unique: true });
    await queryInterface.addIndex('notification_deliveries', ['status', 'nextAttemptAt'], { name: 'notification_deliveries_due' });

    await queryInterface.createTable('notification_preferences', {
      id,
      userId: { ...user },
      type: { type: Sequelize.STRING(100), allowNull: false, defaultValue: '*' },
      channel: { type: Sequelize.STRING(20), allowNull: false, defaultValue: '*' },
      enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      quietStart: { type: Sequelize.STRING(5), allowNull: true },
      quietEnd: { type: Sequelize.STRING(5), allowNull: true },
      timezone: { type: Sequelize.STRING(64), allowNull: true },
      ...stamps
    });
    await queryInterface.addIndex('notification_preferences', ['userId', 'type', 'channel'], { name: 'notification_preferences_user_type_channel', unique: true });

    await queryInterface.createTable('notification_devices', {
      id,
      userId: { ...user },
      token: { type: Sequelize.STRING(512), allowNull: false },
      platform: { type: Sequelize.STRING(20), allowNull: true },
      ...stamps
    });
    await queryInterface.addIndex('notification_devices', ['token'], { name: 'notification_devices_token', unique: true });
    await queryInterface.addIndex('notification_devices', ['userId'], { name: 'notification_devices_user_id' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('notification_devices');
    await queryInterface.dropTable('notification_preferences');
    await queryInterface.dropTable('notification_deliveries');
    await queryInterface.dropTable('notifications');
  }
};
