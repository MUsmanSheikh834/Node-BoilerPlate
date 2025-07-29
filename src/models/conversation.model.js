const { DataTypes } = require('sequelize');

const defineConversationModel = (masterDb) => {
    const Conversation = masterDb.define('Conversation', {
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
            type: DataTypes.ENUM(['dm','conclave']),
            default:'dm'
            
        },
        isClosed: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            default: false
        },
        public: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            default: false
        },
        lastMessageAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        status: {
            type: DataTypes.ENUM('dm', 'conclave', 'self', 'channel'),
            defaultValue: 'dm'
        },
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