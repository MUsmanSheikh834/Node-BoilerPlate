const { DataTypes } = require('sequelize');
const { logger } = require('../utils/logger');

const defineMessageModel = (masterDb) => {
    const Message = masterDb.define('Message', {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        forwarded: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
        },
        pinned: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
        },
        originalMessageId: {
            type: DataTypes.UUID,
            allowNull: true,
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
                const { deleteMultipleFiles } = require("../helpers/file.helper");

                try {
                    const {
                        MessageRead,
                        MessageAssociation,
                        MessageAttachments,
                        Draft,
                        Saved
                    } = message.sequelize.models;

                    const attachments = await MessageAttachments?.findAll({
                        where: { messageId: message.id },
                        transaction: options.transaction,
                        // paranoid:false,
                        attributes: ['key'],
                        raw: true
                    })


                    await Promise.all([
                        await MessageRead?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        }),
                        await MessageAssociation?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        }),

                        await MessageAttachments?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        }),

                        await Draft?.destroy({
                            where: {
                                messageId: message.id
                            },
                            force: true,
                            transaction: options.transaction
                        }),
                        await Saved?.destroy({
                            where: { messageId: message.id },
                            force: true,
                            transaction: options.transaction
                        })
                    ]);

                    if (attachments && attachments?.length > 0) await deleteMultipleFiles(message.senderId, attachments);


                } catch (error) {
                    logger.error('Error cleaning up message dependencies:' + error);
                    throw error;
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