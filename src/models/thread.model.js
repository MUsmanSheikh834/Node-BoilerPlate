const { DataTypes } = require('sequelize');

const defineThreadModel = (masterDb) => {
    const Thread = masterDb.define('Thread', {

    }, {
        tableName: 'Thread',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return Thread;
};

module.exports = defineThreadModel;