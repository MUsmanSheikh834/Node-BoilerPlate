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
            defaultValue: false,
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
            allowNull: true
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
            afterDestroy: async (message, options) => {

                try {
                    const {
                        MessageRead,
                        MessageReaction,
                        MessageAttachment,
                        Draft,
                        Saved
                    } = message.sequelize.models;

                    await Promise.all([
                        await MessageRead?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        }),
                        await MessageReaction?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        }),
                        await MessageAttachment?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        }),
                        await Draft?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        }),
                        await Saved?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        })
                    ]);
                } catch (error) {
                    logger.error('Error cleaning up message dependencies:' + error);
                    // Continue even if cleanup fails
                }
            },
            beforeUpdate: (message, options) => {
                if (!options.isNew) message.editedAt = new Date();
            },
            afterCreate: (message, options) => {
                const { conversation } = message.sequelize.models;
                if (message.sentAt)
                    conversation.update({ lastMessageAt: message.sentAt }, { where: { id: message.conversationId } })
            }
        }
    });

    return Message;
};

module.exports = defineMessageModel;