const { DataTypes } = require('sequelize');

const defineConversationParticipantModel = (masterDb) => {
    const ConversationParticipant = masterDb.define('conversation-participant', {
        conversationId: {
            type: DataTypes.UUID,
            primaryKey: true
        },
        userId: {
            type: DataTypes.UUID,
            primaryKey: true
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
            defaultValue: 'member',
            validate: {
                isIn: {
                    args: [['member', 'admin', 'owner']],
                    msg: 'Role must be either "member", "admin", "owner"'
                }
            }
        },
    }, {
        tableName: 'conversation-participant',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['createdAt']
            }
        ],
        hooks: {
            beforeDestroy: async (member, options) => {
                member.leftAt = Date.now();
                await member.save();
            }
        }
    });

    return ConversationParticipant;
};

module.exports = defineConversationParticipantModel;