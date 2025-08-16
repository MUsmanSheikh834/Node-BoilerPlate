const { DataTypes } = require('sequelize');

const defineEmojiModel = (masterDb) => {
    const Emoji = masterDb.define('Emoji', {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        symbol: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: '😊',
            validate: {
                notNull: {
                    msg: 'symbol is required'
                },
            }
        },
        description: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        keyWords: {
            type: DataTypes.STRING,
            allowNull: true,
        }

    }, {
        tableName: 'emoji',
        timestamps: true,
        paranoid: false,
        indexes: [
            {
                fields: ['createdAt']
            }
        ]
    });

    return Emoji;
};

module.exports = defineEmojiModel;