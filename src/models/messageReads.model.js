const { DataTypes } = require('sequelize');

const defineMessageReadModel = (masterDb) => {
    const MessageRead = masterDb.define('MessageRead', {
        readAt: {
            type: DataTypes.DATE,
            allowNull: true
        }
    }, {
        tableName: 'MessageRead',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['readAt']
            },
            {
                fields: ['createdAt']
            }
        ]
    });

    return MessageRead;
};

module.exports = defineMessageReadModel;