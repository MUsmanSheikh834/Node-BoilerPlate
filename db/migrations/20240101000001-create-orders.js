'use strict';

// Mirrors src/models/order.model.js (table 'orders', paranoid, FK userId -> users.id)
module.exports = {
  async up(queryInterface, Sequelize) {
    const money = { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 };

    await queryInterface.createTable('orders', {
      id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true, allowNull: false },
      orderNumber: { type: Sequelize.STRING, allowNull: false, unique: true },
      userId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'NO ACTION'
      },
      status: {
        type: Sequelize.ENUM('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded'),
        defaultValue: 'pending'
      },
      items: { type: Sequelize.JSON, allowNull: false, defaultValue: [] },
      subtotal: { ...money },
      tax: { ...money },
      shipping: { ...money },
      discount: { ...money },
      total: { ...money },
      currency: { type: Sequelize.STRING(3), defaultValue: 'USD' },
      paymentMethod: {
        type: Sequelize.ENUM('credit_card', 'debit_card', 'paypal', 'stripe', 'cash'),
        allowNull: true
      },
      paymentStatus: {
        type: Sequelize.ENUM('pending', 'paid', 'failed', 'refunded'),
        defaultValue: 'pending'
      },
      shippingAddress: { type: Sequelize.JSON, allowNull: false },
      billingAddress: { type: Sequelize.JSON, allowNull: false },
      trackingNumber: { type: Sequelize.STRING, allowNull: true },
      notes: { type: Sequelize.TEXT, allowNull: true },
      metadata: { type: Sequelize.JSON, defaultValue: {} },
      processedAt: { type: Sequelize.DATE, allowNull: true },
      shippedAt: { type: Sequelize.DATE, allowNull: true },
      deliveredAt: { type: Sequelize.DATE, allowNull: true },
      cancelledAt: { type: Sequelize.DATE, allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
      deletedAt: { type: Sequelize.DATE, allowNull: true }
    });

    await queryInterface.addIndex('orders', ['orderNumber'], { name: 'orders_order_number' });
    await queryInterface.addIndex('orders', ['userId'], { name: 'orders_user_id' });
    await queryInterface.addIndex('orders', ['status'], { name: 'orders_status' });
    await queryInterface.addIndex('orders', ['createdAt'], { name: 'orders_created_at' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('orders');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_orders_status"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_orders_paymentMethod"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_orders_paymentStatus"');
  }
};
