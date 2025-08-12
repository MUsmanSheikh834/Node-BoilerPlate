const { DataTypes } = require('sequelize');

const defineMessageAssociationModel = (masterDb) => {
    const MessageAssociation = masterDb.define('MessageAssociation', {
        messageId: {
            type: DataTypes.UUID,
            primaryKey: true
        },
        userId: {
            type: DataTypes.UUID,
            primaryKey: true
        },
        emoji: {
            type: DataTypes.UUID,
            allowNull: true
        },
        associationType: {
            type: DataTypes.ENUM('reaction', 'mention'),
            allowNull: false,
            defaultValue: 'mention',
            primaryKey: true,
            validate: {
                isIn: {
                    args: [['reaction', 'mention']],
                    msg: 'associationType must be either "reaction" or "mention"'
                }
            }
        }
    }, {
        tableName: 'message-association',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return MessageAssociation;
};

module.exports = defineMessageAssociationModel;