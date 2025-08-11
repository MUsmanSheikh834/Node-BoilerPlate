const { DataTypes } = require('sequelize');

const defineMessageReadModel = (masterDb) => {
    const MessageRead = masterDb.define('MessageRead', {
        messageId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        userId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        readAt: {
            type: DataTypes.DATE,
            allowNull: true
        }
    }, {
        tableName: 'message-read',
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