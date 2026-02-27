const { DataTypes } = require("sequelize");

const defineCategoryModel = (masterDb) => {
  const Category = masterDb.define(
    "Category",
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      description: {
        type: DataTypes.STRING,
        allowNull: true,
      },
    },
    {
      tableName: "categories",
      timestamps: true,
      indexes: [
        {
          unique: true,
          fields: ["name"],
        },
        {
          fields: ["createdAt"],
        },
        {
          fields: ["updatedAt"],
        },
        {
          fields: ["description"],
        },
      ],
    },
  );
  return Category;
};

module.exports = defineCategoryModel;
