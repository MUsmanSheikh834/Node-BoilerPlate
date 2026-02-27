const { DataTypes } = require("sequelize");
const bcrypt = require("bcrypt");
// const { masterDb } = require('../config/database.config');

const defineUserModel = (masterDb) => {
  const User = masterDb.define(
    "User",
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
        },
      },
      username: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          len: [3, 30],
        },
      },
      password: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      firstName: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      lastName: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      role: {
        type: DataTypes.ENUM("user", "admin", "moderator"),
        defaultValue: "user",
      },
      status: {
        type: DataTypes.ENUM("active", "inactive", "suspended"),
        defaultValue: "active",
      },
      emailVerified: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
      },
      emailVerificationToken: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      passwordResetToken: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      passwordResetExpires: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      lastLoginAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      loginAttempts: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      lockedUntil: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      preferences: {
        type: DataTypes.JSON,
        defaultValue: {},
      },
      phone: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      phoneVerification: {
        type: DataTypes.BOOLEAN,
        allowNull: true,
        defaultValue: false,
      },
      metadata: {
        type: DataTypes.JSON,
        defaultValue: {},
      },
    },
    {
      tableName: "users",
      timestamps: true,
      paranoid: true,
      indexes: [
        {
          fields: ["email"],
        },
        {
          fields: ["username"],
        },
        {
          fields: ["status"],
        },
        {
          fields: ["createdAt"],
        },
      ],
      hooks: {
        beforeCreate: async (user) => {
          if (user.password) {
            user.password = await bcrypt.hash(user.password, 10);
          }
        },
        beforeUpdate: async (user) => {
          if (user.changed("password")) {
            user.password = await bcrypt.hash(user.password, 10);
          }
        },
      },
    },
  );

  // Instance methods
  User.prototype.comparePassword = async function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password);
  };

  User.prototype.isLocked = function () {
    return this.lockedUntil && this.lockedUntil > Date.now();
  };

  User.prototype.incrementLoginAttempts = async function () {
    if (this.lockedUntil && this.lockedUntil < Date.now()) {
      return this.update({
        loginAttempts: 1,
        lockedUntil: null,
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

  User.prototype.resetLoginAttempts = async function () {
    return this.update({
      loginAttempts: 0,
      lockedUntil: null,
    });
  };

  User.prototype.toJSON = function () {
    const values = { ...this.get() };
    delete values.emailVerificationToken;
    delete values.passwordResetToken;
    delete values.deletedAt;
    return values;
  };

  // Class methods
  User.findByEmail = async function (email) {
    return this.findOne({ where: { email } });
  };

  User.findByUsername = async function (username) {
    return this.findOne({ where: { username } });
  };

  User.findActive = async function () {
    return this.findAll({ where: { status: "active" } });
  };

  return User;
};

module.exports = defineUserModel;
