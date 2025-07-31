const { DataTypes } = require('sequelize');

const defineMessageReactionModel = (masterDb) => {
    const MessageReaction = masterDb.define('MessageReaction', {
        reactedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        emoji: {
            type: DataTypes.ENUM('In Progress', 'Completed', 'Archived'),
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