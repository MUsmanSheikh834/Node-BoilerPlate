const { DataTypes } = require('sequelize');

const defineDraftModel = (masterDb) => {
    const Draft = masterDb.define('Draft', {
        userId:{
            type: DataTypes.UUID,
            primaryKey:true
        },
        conversationId:{
            type: DataTypes.UUID,
            primaryKey:true
        }
        
        // id: {
        //     type: DataTypes.UUID,
        //     defaultValue: DataTypes.UUIDV4,
        //     primaryKey: true
        // }
    }, {
        tableName: 'draft',
        timestamps: true,
        paranoid: false,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    
    });

    return Draft;
};

module.exports = defineDraftModel;