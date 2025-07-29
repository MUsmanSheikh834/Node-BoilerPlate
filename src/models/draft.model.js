const { DataTypes } = require('sequelize');

const defineDraftModel = (masterDb) => {
    const Draft = masterDb.define('Draft', {

    }, {
        tableName: 'draft',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return Draft;
};

module.exports = defineDraftModel;