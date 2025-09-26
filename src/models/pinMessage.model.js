const { DataTypes } = require('sequelize');

const definePinnedMessageModel = (masterDb) => {
    const PinnedMessage = masterDb.define('PinMessage', {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        messageId: {
            type: DataTypes.UUID,
            allowNull: false,
            validate: {
                notNull: {
                    msg: 'Pinned message must reference a valid message.'
                }
            }
        },
        conversationId: {
            type: DataTypes.UUID,
            allowNull: false,
            validate: {
                notNull: {
                    msg: 'Pinned message must belong to a conversation.'
                }
            }
        },
        pinnedBy: {
            type: DataTypes.UUID,
            allowNull: false,
            validate: {
                notNull: {
                    msg: 'Pinned message must have a user who pinned it.'
                }
            }
        },
        pinnedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            validate: {
                notNull: {
                    msg: 'Pinned at timestamp is required.'
                },
                isDate: {
                    msg: 'Pinned at must be a valid date.'
                }
            }
        }
    }, {
        tableName: 'pin-message',
        timestamps: true,
        paranoid: false,
        indexes: [
            {
                fields: ['conversationId']
            },
            {
                fields: ['messageId', 'conversationId'],
                unique: true,
                name: 'unique_pin_per_message'
            }
        ]
    });

    return PinnedMessage;
};

module.exports = definePinnedMessageModel;
