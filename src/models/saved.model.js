const { DataTypes } = require('sequelize');

const defineSavedModel = (masterDb) => {
    const Saved = masterDb.define('Saved', {
        status: {
            type: DataTypes.ENUM('In Progress', 'Completed', 'Archived'),
            allowNull: false,
            default: 'In Progress'
        }
    }, {
        tableName: 'saved',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return Saved;
};

module.exports = defineSavedModel;