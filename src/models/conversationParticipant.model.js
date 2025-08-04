const { DataTypes } = require('sequelize');

const defineConversationParticipantModel = (masterDb) => {
    const ConversationParticipant = masterDb.define('conversation-participant', {
        conversationId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        userId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        joinedAt: {
            type: DataTypes.DATE,
            defaultValue: DataTypes.NOW,
            allowNull: true
        },
        leftAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        mutedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        archivedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        role: {
            type: DataTypes.ENUM('member', 'admin', 'owner'),
            defaultValue: 'member'
        },
    }, {
        tableName: 'conversation-participant',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return ConversationParticipant;
};

module.exports = defineConversationParticipantModel;