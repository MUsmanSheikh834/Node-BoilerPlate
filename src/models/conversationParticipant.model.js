const { DataTypes } = require('sequelize');

const defineConversationParticipantModel = (masterDb) => {
    const ConversationParticipant = masterDb.define('ConversationParticipant', {
        joinedAt: {
            type: DataTypes.DATE,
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
        tableName: 'ConversationParticipant',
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