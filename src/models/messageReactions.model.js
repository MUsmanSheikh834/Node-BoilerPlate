const { DataTypes } = require('sequelize');

const defineMessageReactionModel = (masterDb) => {
    const MessageReaction = masterDb.define('MessageReaction', {
        messageId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        userId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        reactedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        emoji: {
            type: DataTypes.STRING,
            allowNull: false
        }
    }, {
        tableName: 'message-reaction',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return MessageReaction;
};

module.exports = defineMessageReactionModel;