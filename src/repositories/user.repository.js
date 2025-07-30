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

      const { attachments, conversationId, ...other } = data;

      const sequelize = getDatabase('read');
      const t = await sequelize.transaction();
      const messageRead = []
      let result;

      try {

        if (attachments && attachments.length > 0) {
          result = await Message.create({ ...other, conversationId, sendAt: Date.now(), attachments }, { include: ['attachments'], transaction: t });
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
        return { ...result.toJSON(), id: draft.id, messageId: result.id };

      } catch (error) {
        await t.rollback();
        throw error;
      }

    },

    async createSaved(data) {

      const { messageId, userId, status } = data;
      const { Drafts, Message, Saved } = models;

      const actions = {
        'checkDraftsAndCreate': async ({ conversationId }) => {
          const draft = await Drafts.findByPk(messageId);
          if (!draft) throw new Error("Message not found in drafts");
          return await Saved.create({ messageId: draft.messageId, userId, status: status || 'In Progress', conversationId });
        },
        'createSaved': async ({ conversationId }) => {
          return await Saved.create({ messageId, userId, status: status || 'Completed', conversationId })
        }
      }

      const message = await Message.findByPk(messageId);
      if (!message || (message.sendAt && data.status == 'In Progress')) throw new Error("Invalid data to save the message");

      const { sendAt } = message;
      return await actions[sendAt ? 'checkDraftsAndCreate' : 'createSaved']({ conversationId: message.conversationId })

    },

    async findMessages(model, options) {

      const types = {
        'drafts': models.Drafts,
        'saved': models.Saved,
        'threads': models.Threads,
        'message': models.Message,
      }
      return await types[model].findAll(options)

    },

    async findConversations(userId, conversationId) {
      const { formatResults } = require('../helpers/queryBuilders.helper');
      const { User, ConversationParticipant, Conversation } = models;
      const where = {}
      const { Op } = require('sequelize');

      if (conversationId) where.conversationId = conversationId
      const user = await User.findByPk(userId, {
        include: [{
          model: Conversation,
          // include: [{
          //   model: ConversationParticipant,
          //   as: 'members',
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
          required: true
        }]
      });


      if (!user) throw new Error('Failed to find the user');
      // const result = { ...user?.conversations;
      return await formatResults(user?.conversations, { type: 'conversation-formatter' })({ userId, ConversationParticipant, Op });
    },

    async createConversation(userId, data) {
      const { getDatabase } = require('../config/database.config');
      const sequelize = getDatabase('write');

      const { Conversation } = models;
      const { type, title, public = false, members, organizationId } = data;

      if (!type || !title || !members || members.length <= 0) throw new Error('type, title, and member details required');

      const t = await sequelize.transaction();
      try {

        const conversation = await Conversation.create({
          type, title, public, createdBy: userId, organizationId, members: [...members, { id: userId }].map(member => (member.id === userId ? { userId, role: 'admin' } : { userId: member.id }))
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

      if (conversationId) include.push({ model: Conversation, where: { id: conversationId } })

      const members = await User.findAll({
        include,
        where: { organizationId }
      });

      if (!members) throw new Error('Failed to find the members');
      return members;
    },

    async checkExistingDM(currentUserId, memberId) {

      const { Op, Sequelize } = require('sequelize');
      const existingDm = await models.Conversation.findOne({
        where: {
          type: 'dm',
        },
        include: [
          {
            model: models.ConversationParticipant,
            as: 'members',
            where: {
              userId: {
                [Op.in]: [currentUserId, memberId],
              },
            },
            attributes: ['userId'],
          },
        ],
        // group: ['conversation.id'],
        // having: Sequelize.literal(`COUNT(DISTINCT "members"."userId") = 2`)
      });
      return existingDm;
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