const { DataTypes } = require('sequelize');

const defineMessageAttachementsModel = (masterDb) => {
    const MessageAttachements = masterDb.define('MessageAttachements', {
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
            allowNull: false
        },
        mimeType: {
            type: DataTypes.STRING,
            allowNull: true
        },
        byteSize: {
            type: DataTypes.INTEGER,
            allowNull: false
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
        tableName: 'MessageAttachementss',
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
            beforeCreate: async (MessageAttachements) => {
                if (MessageAttachements.password) {
                    MessageAttachements.password = await bcrypt.hash(MessageAttachements.password, 10);
                }
            },
            beforeUpdate: async (MessageAttachements) => {
                if (MessageAttachements.changed('password')) {
                    MessageAttachements.password = await bcrypt.hash(MessageAttachements.password, 10);
                }
            }
        }
    });

    // Instance methods
    MessageAttachements.prototype.comparePassword = async function (candidatePassword) {
        return bcrypt.compare(candidatePassword, this.password);
    };

    MessageAttachements.prototype.isLocked = function () {
        return this.lockedUntil && this.lockedUntil > Date.now();
    };

    MessageAttachements.prototype.incrementLoginAttempts = async function () {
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

    MessageAttachements.prototype.resetLoginAttempts = async function () {
        return this.update({
            loginAttempts: 0,
            lockedUntil: null
        });
    };

    MessageAttachements.prototype.toJSON = function () {
        const values = { ...this.get() };
        delete values.password;
        delete values.emailVerificationToken;
        delete values.passwordResetToken;
        delete values.deletedAt;
        return values;
    };

    // Class methods
    MessageAttachements.findByEmail = async function (email) {
        return this.findOne({ where: { email } });
    };

    MessageAttachements.findByMessageAttachementsname = async function (MessageAttachementsname) {
        return this.findOne({ where: { MessageAttachementsname } });
    };

    MessageAttachements.findActive = async function () {
        return this.findAll({ where: { status: 'active' } });
    };

    return MessageAttachements;
};

module.exports = defineMessageAttachementsModel;