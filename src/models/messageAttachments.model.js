const { DataTypes } = require('sequelize');

const defineMessageAttachmentsModel = (masterDb) => {
    const MessageAttachments = masterDb.define('MessageAttachments', {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        storageUri: {
            type: DataTypes.STRING
        },
        mediaCategory: {
            type: DataTypes.ENUM('image', 'video', 'file', 'pdf', 'docs', 'xls'),
            allowNull: false,
            validate: {
                notNull: {
                    msg: 'Media category is required'
                },
                isIn: {
                    args: [['image', 'video', 'file', 'pdf', 'docs', 'xls']],
                    msg: 'Media category must be one of: image, video, file, pdf, docs, or xls'
                }
            }
        },
        mimeType: {
            type: DataTypes.STRING,
            allowNull: true
        },
        byteSize: {
            type: DataTypes.INTEGER,
            allowNull: false,
            validate: {
                notNull: {
                    msg: 'Byte size is required'
                }
            }
        },
        width: {
            type: DataTypes.INTEGER,
            defaultValue: 0
        },
        height: {
            type: DataTypes.INTEGER,
            allowNull: false
        },
        key: {
            type: DataTypes.STRING,
        },
        duration: {
            type: DataTypes.INTEGER,
            allowNull: false
        }
    }, {
        tableName: 'message-attachmentss',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['mediaCategory']
            },
            {
                fields: ['createdAt']
            }
        ]
    });

    return MessageAttachments;
};

module.exports = defineMessageAttachmentsModel;