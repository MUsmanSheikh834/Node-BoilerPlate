const { DataTypes } = require('sequelize');

const defineSavedModel = (masterDb) => {
    const Saved = masterDb.define('Saved', {
        messageId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        userId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        conversationId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        status: {
            type: DataTypes.ENUM('In Progress', 'Completed', 'Archived'),
            allowNull: false,
            defaultValue: 'In Progress'
        }
    }, {
        tableName: 'saved',
        timestamps: true,
        paranoid: false,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return Saved;
};

module.exports = defineSavedModel;