'use strict';

// Mirrors src/models/user.model.js (table 'users', paranoid, timestamps)
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('users', {
      id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true, allowNull: false },
      email: { type: Sequelize.STRING, allowNull: false, unique: true },
      username: { type: Sequelize.STRING, allowNull: false, unique: true },
      password: { type: Sequelize.STRING, allowNull: false },
      firstName: { type: Sequelize.STRING, allowNull: false },
      lastName: { type: Sequelize.STRING, allowNull: false },
      role: { type: Sequelize.ENUM('user', 'admin', 'moderator'), defaultValue: 'user' },
      status: { type: Sequelize.ENUM('active', 'inactive', 'suspended'), defaultValue: 'active' },
      emailVerified: { type: Sequelize.BOOLEAN, defaultValue: false },
      emailVerificationToken: { type: Sequelize.STRING, allowNull: true },
      passwordResetToken: { type: Sequelize.STRING, allowNull: true },
      passwordResetExpires: { type: Sequelize.DATE, allowNull: true },
      lastLoginAt: { type: Sequelize.DATE, allowNull: true },
      loginAttempts: { type: Sequelize.INTEGER, defaultValue: 0 },
      lockedUntil: { type: Sequelize.DATE, allowNull: true },
      phone: { type: Sequelize.STRING, allowNull: true },
      address: { type: Sequelize.JSON, allowNull: true },
      dateOfBirth: { type: Sequelize.DATE, allowNull: true },
      preferences: { type: Sequelize.JSON, defaultValue: {} },
      metadata: { type: Sequelize.JSON, defaultValue: {} },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
      deletedAt: { type: Sequelize.DATE, allowNull: true }
    });

    await queryInterface.addIndex('users', ['email'], { name: 'users_email' });
    await queryInterface.addIndex('users', ['username'], { name: 'users_username' });
    await queryInterface.addIndex('users', ['status'], { name: 'users_status' });
    await queryInterface.addIndex('users', ['createdAt'], { name: 'users_created_at' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('users');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_users_role"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_users_status"');
  }
};
