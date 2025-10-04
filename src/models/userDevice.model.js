const { DataTypes } = require('sequelize');

const defineUserDeviceModel = (masterDb) => {

    const UserDevice = masterDb.define('UserDevice', {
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
                fields: ['userId', 'deviceId', 'platform'],
            },
        ],
        tableName: 'user-device',
        timestamps: true,
    });

    return UserDevice;
}
module.exports = defineUserDeviceModel;
