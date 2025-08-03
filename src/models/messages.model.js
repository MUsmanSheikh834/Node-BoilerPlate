const { DataTypes } = require('sequelize');

const defineMessageModel = (masterDb) => {
    const Message = masterDb.define('Message', {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        forwarded: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        sentAt: {
            type: DataTypes.DATE,
            allowNull: true,
            defaultValue: DataTypes.NOW
        },
        editedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        deletedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        content: {
            type: DataTypes.TEXT,
            allowNull: false
        }
    }, {
        tableName: 'message',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['sentAt']
            },
            {
                fields: ['createdAt']
            }
        ],
        hooks: {
            beforeUpdate: (message, options) => {
                message.editedAt = new Date();
            }
        }
    });

    return Message;
};

module.exports = defineMessageModel;