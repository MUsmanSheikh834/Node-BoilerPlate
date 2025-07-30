const { DataTypes } = require('sequelize');

const defineDraftModel = (masterDb) => {
    const Draft = masterDb.define('Draft', {
        // id: {
        //     type: DataTypes.UUID,
        //     defaultValue: DataTypes.UUIDV4,
        //     primaryKey: true
        // }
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