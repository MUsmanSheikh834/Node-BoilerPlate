const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database.config');

const UserDevice = sequelize.define('UserDevice', {
    userId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    fcmToken: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    platform: {
        type: DataTypes.ENUM('android', 'web'),
        allowNull: false,
    },
    deviceId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
}, {
    indexes: [
        {
            unique: true,
            fields: ['userId', 'deviceId'],
        },
    ],
    tableName: 'user_devices',
    timestamps: true,
});

module.exports = UserDevice;
