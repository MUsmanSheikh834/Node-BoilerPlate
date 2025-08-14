const { DataTypes } = require('sequelize');
const bcrypt = require('bcrypt');
// const { masterDb } = require('../config/database.config');

const defineOrganizationModel = (masterDb) => {
    const Organization = masterDb.define('Organization', {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        email: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: {
                msg: 'Email address is already registered'
            },
            validate: {
                isEmail: true,
                notNull: {
                    msg: 'Email is required'
                },
            }
        },
        name: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: {
                msg: 'This orgnization name is already registered'
            },
            validate: {
                len: {
                    args: [3, 30],
                    msg: 'Organization name length must be between 3 and 30 characters'
                },
                notNull: {
                    msg: 'Name is required'
                },
            }
        },
        avatarUrl: {
            type: DataTypes.STRING
        },
        phone: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true,
            validate: {
                len: {
                    args: [11],
                    msg: 'Phone number length must be 11'
                },
                notNull: {
                    msg: 'Phone number is required'
                },
            }
        }
    }, {
        tableName: 'organization',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['email']
            },
            {
                fields: ['createdAt']
            }
        ],
        hooks: {
            beforeCreate: async (Organization) => {
                if (Organization.password) {
                    Organization.password = await bcrypt.hash(Organization.password, 10);
                }
            },
            beforeUpdate: async (Organization) => {
                if (Organization.changed('password')) {
                    Organization.password = await bcrypt.hash(Organization.password, 10);
                }
            }
        }
    });

    // Instance methods
    Organization.prototype.comparePassword = async function (candidatePassword) {
        return bcrypt.compare(candidatePassword, this.password);
    };

    Organization.prototype.isLocked = function () {
        return this.lockedUntil && this.lockedUntil > Date.now();
    };

    Organization.prototype.incrementLoginAttempts = async function () {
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

    Organization.prototype.resetLoginAttempts = async function () {
        return this.update({
            loginAttempts: 0,
            lockedUntil: null
        });
    };

    // Class methods
    Organization.findByEmail = async function (email) {
        return this.findOne({ where: { email } });
    };

    return Organization;
};

module.exports = defineOrganizationModel;