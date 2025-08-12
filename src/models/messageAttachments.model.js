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
        ],
        hooks: {
            beforeCreate: async (MessageAttachments) => {
                if (MessageAttachments.password) {
                    MessageAttachments.password = await bcrypt.hash(MessageAttachments.password, 10);
                }
            },
            beforeUpdate: async (MessageAttachments) => {
                if (MessageAttachments.changed('password')) {
                    MessageAttachments.password = await bcrypt.hash(MessageAttachments.password, 10);
                }
            }
        }
    });

    // Instance methods
    MessageAttachments.prototype.comparePassword = async function (candidatePassword) {
        return bcrypt.compare(candidatePassword, this.password);
    };

    MessageAttachments.prototype.isLocked = function () {
        return this.lockedUntil && this.lockedUntil > Date.now();
    };

    MessageAttachments.prototype.incrementLoginAttempts = async function () {
        if (this.lockedUntil && this.lockedUntil < Date.now()) {
            return this.update({
                loginAttempts: 1,
                lockedUntil: null
            });
        }

        const updates = { loginAttempts: this.loginAttempts + 1 };
        const maxAttempts = 5;
        const lockTime = 2 * 60 * 60 * 1000; // 2 hours

        if (this.loginAttempts + 1 >= maxAttempts && !this.lockedUntil) {
            updates.lockedUntil = new Date(Date.now() + lockTime);
        }

        return this.update(updates);
    };

    MessageAttachments.prototype.resetLoginAttempts = async function () {
        return this.update({
            loginAttempts: 0,
            lockedUntil: null
        });
    };

    MessageAttachments.prototype.toJSON = function () {
        const values = { ...this.get() };
        delete values.password;
        delete values.emailVerificationToken;
        delete values.passwordResetToken;
        delete values.deletedAt;
        return values;
    };


    return MessageAttachments;
};

module.exports = defineMessageAttachmentsModel;