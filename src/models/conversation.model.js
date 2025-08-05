const { DataTypes } = require('sequelize');

const defineConversationModel = (masterDb) => {
    const Conversation = masterDb.define('conversation', {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        title: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true,
            validate: {
                len: [5, 10]
            }
        },
        type: {
            type: DataTypes.ENUM(['dm','conclave','ideation']),
            defaultValue:'conclave'
            
        },
        isClosed: {
            type: DataTypes.BOOLEAN,
            defaultValue: false
        },
        public: {
            type: DataTypes.BOOLEAN,
            defaultValue: false
        },
        description: {
            type: DataTypes.STRING
        },
         toggle: {
            type: DataTypes.BOOLEAN,
            defaultValue: false
        },
        lastMessageAt: {
            type: DataTypes.DATE,
            allowNull: true
        }
    }, {
        tableName: 'conversation',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['lastMessageAt']
            },
            {
                fields: ['createdAt']
            }
        ]
    });

    Conversation.prototype.isLocked = function () {
        return this.lockedUntil && this.lockedUntil > Date.now();
    };

    return Conversation;
};

module.exports = defineConversationModel;