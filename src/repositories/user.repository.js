const { User } = require('../models');
const { createBaseRepository } = require('./index');
const { cache } = require('../config/cache.config');
const { logger } = require('../utils/logger');

const createUserRepository = ({ models }) => {
  const User = models.User
  const baseRepository = createBaseRepository(User);

  return {
    ...baseRepository,

    async findByEmail(email) {
      const cacheKey = `user:email:${email}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        const object = User.build(cached, { isNewRecord: false })
        logger.debug(`Cache hit for user email: ${email}`);
        return object;
      }

      const user = await User.findByEmail(email);

      if (user) {
        await cache.set(cacheKey, user.toJSON(), 3600);
      }

      return user;
    },

    async findByUsername(username) {
      const cacheKey = `user:username:${username}`;

      // Try cache first
      const cached = await cache.get(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for username: ${username}`);
        return cached;
      }

      const user = await User.findByUsername(username);

      if (user) {
        await cache.set(cacheKey, user.toJSON(), 3600);
      }

      return user;
    },

    async createMessage(data) {

      const { getDatabase } = require('../config/database.config');

      const { Message, MessageAttachment, ConversationParticipant, MessageRead } = models;
      if (!Message || !MessageAttachment) throw new Error("Models not found");

      const { attachments, ...other } = data;
      const { conversationId } = data;

      const sequelize = getDatabase('read');
      const t = await sequelize.transaction();
      const messageRead = []
      let result;

      try {

        if (attachments && attachments.length > 0) {
          result = await Message.create({ ...other, sendAt: Date.now(), attachments }, { include: ['attachments'], transaction: t });
        }
        else result = await Message.create(data);

        const participants = await ConversationParticipant.findAll({ where: { conversationId } });
        for (const mem of participants) {
          messageRead.push({ messageId: result.id, userId: mem.userId })
        }

        await MessageRead.bulkCreate(messageRead, { transaction: t })

        await t.commit();
        return result;

      } catch (error) {

        await t.rollback();
        throw error;

      }

    },

    async createDraft(data) {

      const { getDatabase } = require('../config/database.config');

      const { Message, MessageAttachment, Drafts } = models;
      if (!Message || !MessageAttachment) throw new Error("Models not found");

      const sequelize = getDatabase('read');
      const t = await sequelize.transaction();
      try {

        const { attachments, ...other } = data
        let result;

        if (attachments && attachments.length > 0) {
          result = await Message.create({ ...other, attachments }, { include: ['attachments'] });
        }
        else result = await Message.create(data);

        const draft = await Drafts.create({ userId: data.senderId, messageId: result.id, conversationId: data.conversationId })

        await t.commit();
        return { ...result, id: draft.id, messageId: result.id };

      } catch (error) {
        await t.rollback();
        throw error;
      }

    },

    async findMessages(userId, options) {
      const { Op } = require('sequelize');
      const { conversationId, type, status, unread, limit = 10, offset = 0 } = options;

      let include = ['attachments'];
      let modelToQuery = models.Message;
      let where = {};

      if (conversationId) where.conversationId = conversationId;

      // Always include MessageRead for the user
      include.push({
        model: models.MessageRead,
        where: { userId },
        required: true  // LEFT JOIN to include messages even without reads
      });

      if (unread !== undefined && type !== 'drafts') {
        // Add the read/unread filter to the include
        const lastInclude = include[include.length - 1];
        if (unread == false || unread === 'false') {
          // For read messages: readAt is NOT NULL
          lastInclude.where.readAt = { [Op.not]: null };
        } else {
          // For unread messages: readAt IS NULL
          lastInclude.where.readAt = null;
        }
      }

      if (status) where.status = status;

      const types = {
        'drafts': models.Drafts,
        'saved': models.Saved,
        'threads': models.Threads
      }

      if (type) {
        modelToQuery = types[type];
        console.log('include before ', include);
        include.pop();
        include = [{ model: models.Message, as: 'message', include, where }];
        where = { userId }
      }
      else {
        where = { ...where, [Op.or]: [{ senderId: userId }, { receiverId: userId }] }
      }

      const result = await modelToQuery.findAll({ /// querying draft failed
        where,
        include,
        limit,
        offset
      });


      console.log('got this result ', result.map(element => ({ ...element.message, id: element.id })));
      //early return for drafts no readAt mapping required
      if (type === 'drafts') return result.map(element => ({ ...element.message, id: element.id }));
      // else if (type) { // either thread or saved: need to map messages;
      //   result.map(element => ({

      //   }))
      // }

      const sent = result.map(element => {
        const { MessageReads, message, ...other } = element.toJSON();
        console.log('transforming ', MessageReads, other)
        return type ? { ...other, ...message, readAt: MessageReads?.[0]?.readAt } : { ...other, readAt: MessageReads?.[0]?.readAt || null }
      });

      return sent;
    },

    async findConversations(userId, conversationId) {
      const { User, ConversationParticipant, Conversation } = models;
      const where = {}
      const { Op } = require('sequelize');

      if (conversationId) where.conversationId = conversationId
      const user = await User.findByPk(userId, {
        include: [{
          model: Conversation,
          // include: [{
          //   model: 'members',
          //   where: {
          //     userId: {
          //       [Op.ne]: userId // exclude the current user
          //     }
          //   },
          //   include: [{
          //     model: User,
          //     as: 'member' // alias used in association
          //   }]
          // }],
          required: false
        }]
      });


      if (!user) throw new Error('Failed to find the user');
      const promises = user.conversations?.map(async (conversation) => {

        let { id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId } = conversation;

        let intermediate;

        if (type === 'dm') intermediate = await ConversationParticipant.findOne({ where: { [Op.and]: [{ conversationId: id }, { userId: { [Op.not]: userId } }] }, include: 'members' });
        if (intermediate) title = intermediate.members.displayName;

        return {
          id, title, type, isClosed, public, lastMessageAt, createdAt, updatedAt, deletedAt, organizationId
        }
      });

      return promises ? await Promise.all(promises) : [];
    },

    async createConversation(userId, data) {
      const { getDatabase } = require('../config/database.config');
      const sequelize = getDatabase('write');

      const { Conversation } = models;
      const { type, title, public = false, members } = data;

      if (!type || !title || !members || members.length <= 0) throw new Error('type, title, and member details required');

      const t = await sequelize.transaction();
      try {

        const conversation = await Conversation.create({
          type, title, public, createdBy: userId, members: [...members, { id: userId }].map(member => (member.id === userId ? { userId, role: 'admin' } : { userId: member.id }))
        }, {
          include: ['members'],
          transaction: t
        })

        if (!conversation) throw new Error('Failed to create the conversation');
        await t.commit();
        return conversation;
      } catch (error) {
        await t.rollback();
        throw error;
      }
    },

    async findMembers(filter) {

      const { conversationId, organizationId } = filter;

      const { User, ConversationParticipant, Conversation } = models;
      const where = {}, include = [];
      const { Op } = require('sequelize');

      if (conversationId) include.push({ model: Conversation, where: { conversationId } })

      const members = await User.findAll({
        include,
        where: { organizationId }
      });

      if (!members) throw new Error('Failed to find the members');
      return members;
    },

    async findActiveUsers(options = {}) {
      return baseRepository.findAll({ status: 'active' }, options);
    },

    async searchUsers(searchTerm, options = {}) {
      const { Op } = require('sequelize');

      return baseRepository.findAll({
        [Op.or]: [
          { email: { [Op.like]: `%${searchTerm}%` } },
          { username: { [Op.like]: `%${searchTerm}%` } },
          { firstName: { [Op.like]: `%${searchTerm}%` } },
          { lastName: { [Op.like]: `%${searchTerm}%` } }
        ]
      }, options);
    },

    async updateLastLogin(userId) {
      return baseRepository.update(userId, {
        lastLoginAt: new Date(),
        loginAttempts: 0,
        lockedUntil: null
      });
    },

    async verifyEmail(userId, token) {
      const user = await baseRepository.findById(userId);

      if (!user || user.emailVerificationToken !== token) {
        throw new Error('Invalid verification token');
      }

      return baseRepository.update(userId, {
        emailVerified: true,
        emailVerificationToken: null
      });
    },

    async setPasswordResetToken(userId, token, expires) {
      return baseRepository.update(userId, {
        passwordResetToken: token,
        passwordResetExpires: expires
      });
    },

    async resetPassword(userId, token, newPassword) {
      const user = await baseRepository.findById(userId);

      if (!user || user.passwordResetToken !== token) {
        throw new Error('Invalid reset token');
      }

      if (user.passwordResetExpires < new Date()) {
        throw new Error('Reset token expired');
      }

      return baseRepository.update(userId, {
        password: newPassword,
        passwordResetToken: null,
        passwordResetExpires: null
      });
    },

    async getUserStatistics() {
      const { Op } = require('sequelize');
      const { getDatabase } = require('../config/database.config');
      const masterDb = getDatabase('write')
      const stats = await User.findAll({
        attributes: [
          [masterDb.fn('COUNT', masterDb.col('id')), 'total'],
          [masterDb.fn('COUNT', masterDb.literal('CASE WHEN status = "active" THEN 1 END')), 'active'],
          [masterDb.fn('COUNT', masterDb.literal('CASE WHEN emailVerified = true THEN 1 END')), 'verified'],
          'role'
        ],
        group: ['role']
      });

      return stats;
    },

    async cleanupExpiredTokens() {
      const { Op } = require('sequelize');

      return baseRepository.updateWhere({
        passwordResetExpires: {
          [Op.lt]: new Date()
        }
      }, {
        passwordResetToken: null,
        passwordResetExpires: null
      });
    }
  };
};

module.exports = { createUserRepository };