// const { logger } = require('../utils/logger');
const { v4: uuidv4 } = require('uuid');


const createConversationMediator = container => {

    const { userService, conversationService, conversationStrategy, aiStrategy, queue, logger: loggerObj } = container.resolveAll();
    const { logger } = loggerObj;

    // Utility function to generate correlation ID and store metadata in cache
    const generateCorrelationIdAndStoreMeta = async (metadata, ttl = 300) => {
        const correlationId = uuidv4();

        const { cache } = container.resolve('cache');
        await cache.set(`${correlationId}:meta`, metadata, ttl);
        return correlationId;
    };

    const mediator = {
        async getMessages(userId, filters) {
            logger.info('Mediator: Entering getMessages function');
            try {
                const advanceSearchFields = ['advanceSearchField', 'fromDate', 'toDate']

                if (!advanceSearchFields.every(field => !filters[field]) && !advanceSearchFields.every(field => filters[field]))
                    throw new Error('Advance search needs complete fields')

                const messages = await conversationService.getMessages(userId, filters)

                if (filters.type === 'saved') {
                    // const msgMetas = await conversationService.getMessageMetaInBulk({
                    //     messages: messages.result
                    // });
                    // // Build a dictionary for quick lookup
                    // const metaMap = new Map(msgMetas.map(meta => [meta.id, meta]));
                    // // Merge each message with its corresponding meta
                    // messages.result = messages.result.map(message => ({
                    //     ...message,
                    //     metaData: metaMap.get(message.id) || { unmatched: true }
                    // }));
                    messages.result = await conversationStrategy.associateMessageMetas({ messages: messages.result });
                }

                logger.info('Mediator: Exiting getMessages function');
                return messages;
            } catch (error) {
                logger.error(`Mediator: Get messages failed: ${error}`);
                throw error;
            }
        },
        async createMessage(userId, data) {
            logger.info('Mediator: Entering createMessage function');
            const { conversationId, organizationId, parentMessageId } = data;
            let parentMessage = null;

            try {
                logger.debug('Creating the message')
                const message = await conversationService.createMessage(userId, data)
                logger.debug('Fetching the sender')
                const user = await userService.getUserById(userId)
                logger.debug('Fetching the toggle state of the conversation')
                const { toggle } = await conversationService.getToggle({ conversationId })
                if (parentMessageId) {
                    logger.debug('Fetching the parent message')
                    const rawData = await conversationService.getMessages(userId, { organizationId, messageId: parentMessageId })
                    const rawParent = rawData?.result?.[0]
                    parentMessage = { ...rawParent, attachmentLength: rawParent?.attachments?.length || 0 }
                }

                logger.debug('Preparing the payload')
                const payloadToSend = { ...message.toJSON(), parentMessage, senderId: userId, sender: { id: userId, displayName: user.displayName, avatarUrl: user.avatarUrl } }

                logger.debug('Pushing into queues')
                const { publishToRabbit } = queue;

                if (data.senderId !== process.env.AI_USER_ID) {
                    await publishToRabbit('events', 'service.message', {
                        purpose: 'process_message',
                        data: {
                            ...payloadToSend,
                            correlationId: uuidv4(),
                            organizationId,
                            toggle
                        }
                    });
                }

                if (data?.content?.toLowerCase().includes('@ora')) {
                    logger.debug('Mediator: Message contains @ora, requesting to ai service for response')

                    const correlationId = await generateCorrelationIdAndStoreMeta({
                        organizationId,
                        conversationId,
                        messageId: message.id,
                        purpose: 'chat',
                        advanceSearchParam: { fromDate: null, toDate: null }
                    });

                    logger.debug('Fething the details of the ora');
                    const oraUser = await userService.getUserById(process.env.ORA_USER_ID)
                    const { id, displayName, avatarUrl } = oraUser || oraUser.toJSON();

                    const io = container.resolve('io');
                    logger.debug('Emitting thinking event to ' + conversationId)
                    io.to(conversationId).emit('service:ai-thinking', { conversationId, user: { id, displayName, avatarUrl }, thinking: true })

                    await publishToRabbit('events', 'service.message', {
                        purpose: 'provide_ora',
                        data: {
                            ...payloadToSend,
                            organizationId,
                            purpose: 'chat',
                            advanceSearchParam: { fromDate: null, toDate: null },
                            eventName: 'service:message',
                            messageId: message.id,
                            correlationId
                        }
                    });
                }
                await publishToRabbit('events', 'service:notification.message', { ...payloadToSend, organizationId });

                logger.info('Mediator: Exiting createMessage function');
                return payloadToSend;
            } catch (error) {
                logger.error(`Mediator: create messages failed: ${error}`);
                throw error;
            }
        },

        async showItyThinking(data) {
            logger.info('Mediator: showItyThinking function started with ' + JSON.stringify(data));
            const { conversationId } = data;
            if (!conversationId) {
                logger.error('conversationId is required to emit thinking event');
                return;
            }
            logger.debug('Emitting thinking event to ' + conversationId)
            const io = container.resolve('io');

            logger.debug('Finding the AI user');
            const aiUser = await userService.getUserById(process.env.AI_USER_ID);
            const { id, displayName, avatarUrl } = aiUser || aiUser.toJSON();

            io.to(conversationId).emit('service:ity-thinking', { conversationId, thinking: true });
            io.to(conversationId).emit('service:ai-thinking', { conversationId, user: { id, displayName, avatarUrl }, thinking: true });
            logger.info('Mediator: showItyThinking function ended');
        },

        async updateMessage(userId, messageId, data) {
            logger.info('Mediator: Entering updateMessage function');
            try {
                const message = await conversationService.updateMessage(userId, messageId, data)
                logger.info('Mediator: Exiting updateMessage function');
                return message;
            } catch (error) {
                logger.error(`Mediator: Update message failed: ${error}`);
                throw error;
            }
        },


        async forwardMessage(userId, data) {
            try {
                const message = await conversationService.forwardMessage(userId, data);
                return message;
            } catch (error) {
                logger.error(`Forward message failed: ${error}`);
                throw error;
            }
        },

        async markRead(userId, conversationId) {
            logger.info('Mediator: Entering markRead function');
            try {
                const result = await conversationService.markRead(userId, conversationId);
                logger.info('Mediator: Exiting markRead function');
                return result;
            } catch (error) {
                logger.error(`Mediator: Delete message failed: ${error}`);
                throw error;
            }
        },

        async addMembers(data) {
            logger.info('Mediator: Entering addMembers function');
            try {
                const result = await conversationService.addMembers(data);

                logger.debug('Emitting the new conversation to the members')
                const io = container.resolve('io');
                const newConversationPayload = { conversationId: data.conversationId }
                data.members.forEach(memberId => io.to(`user:${memberId}`).emit('service:new-conversation', newConversationPayload))

                logger.info('Mediator: Exiting addMembers function');
                return result;
            } catch (error) {
                logger.error(`Mediator: Add member(s) failed: ${error}`);
                throw error;
            }
        },

        async toggle(data) {
            logger.info('Mediator: Entering toggle function');
            try {
                const result = await conversationService.toggle(data);
                logger.info('Mediator: Exiting toggle function');
                return result;
            } catch (error) {
                logger.error(`Mediator: toggle failed: ${error}`);
                throw error;
            }
        },

        async getToggle(data) {
            logger.info('Mediator: Entering getToggle function');
            const result = await conversationService.getToggle(data);
            logger.info('Mediator: Exiting getToggle function');
            return result;
        },

        async deleteMessage(data) {
            logger.info('Mediator: Entering deleteMessage function');
            try {
                const result = await conversationService.deleteMessage(data);
                logger.info('Mediator: Exiting deleteMessage function');
                return result;
            } catch (error) {
                logger.error(`Mediator: Delete message failed: ${error}`);
                throw error;
            }
        },

        async createDraft(data) {
            logger.info('Mediator: Entering createDraft function');
            try {
                const message = await conversationService.createDraft(data)
                logger.info('Mediator: Exiting createDraft function');
                return message;
            } catch (error) {
                logger.error(`Mediator: Create draft failed: ${error}`);
                throw error;
            }
        },

        async createPinMessage(data) {
            logger.info('Mediator: Entering createPinMessage function');
            try {
                logger.debug('Finding the message against the provided message id')
                const rawMessage = await conversationService.getMessages(data.pinnedBy, { messageId: data.messageId, limit: null, offset: 0, organizationId: data.organizationId });

                const message = rawMessage?.result?.[0];
                if (!message) {
                    logger.error('Message not found against id ', data.messageId)
                    throw new Error('Failed to pin the message, invalid message id')
                }

                logger.debug('Checking if there are 3 pinned messages already in the conversation')
                const existingPins = await conversationService.getPinMessages({ conversationId: message.conversationId });
                if (existingPins.length >= 3) {
                    logger.error('Cannot pin more than 3 messages in a conversation')
                    throw new Error('Cannot pin more than 3 messages in a conversation')
                }

                logger.debug('Fetching members of the conversation to which the message belongs')
                const membersData = await conversationService.getMembers({ conversationId: message.conversationId, organizationId: data.organizationId })
                const members = membersData.members;

                logger.debug('Checking if the member exists in the conversation to which the message belongs')
                const targetedMember = members.find(member => member.id === data.pinnedBy)
                if (!targetedMember) {
                    logger.error('Member not found against id ', data.pinnedBy)
                    throw new Error('Failed to pin the message, invalid member id')
                }

                const pinMessage = await conversationService.createPinMessage({ ...data, conversationId: message.conversationId })

                logger.info('Mediator: Exiting createPinMessage function');
                return { ...pinMessage.toJSON(), message };
            } catch (error) {
                logger.error(`Mediator: Create pin message failed: ${error}`);
                throw error;
            }
        },

        async unPinMessage(data) {
            logger.info('Mediator: Entering unPinMessage function');
            try {
                logger.debug('Finding the pin message against the provided id')
                const PinMessages = await conversationService.getPinMessages({ ...data, conversationId: data.conversationId });
                const pinMessage = PinMessages?.[0];
                if (!pinMessage) {
                    logger.error('Pin message not found against id ', data.messageId)
                    throw new Error('Failed to unpin the message, invalid message id')
                } else logger.debug('Pin message found' + pinMessage.id + ' for conversation ' + pinMessage.conversationId + ' against message ' + pinMessage.messageId)

                const result = await conversationService.unPinMessage({ ...data, conversationId: pinMessage.conversationId });
                logger.info('Mediator: Exiting unPinMessage function');
                return { ...pinMessage.toJSON() };
            } catch (error) {
                logger.error(`Mediator: Unpin message failed: ${error}`);
                throw error;
            }
        },

        async updateDraft(data) {
            logger.info('Mediator: Entering updateDraft function');
            try {
                logger.debug('Finding the members of the conversation')
                const membersData = await conversationService.getMembers({ ...data, limit: null, offset: 0 });
                const members = membersData.members;

                if (!members.find(member => member.id === data.userId)) {
                    console.log(members, data)
                    throw new Error('Cannot add drafts to others\' conversation');
                }
                else logger.debug('User is in the conversation')

                let message = null;
                if (data?.content?.length === 0) {
                    logger.debug("Cotent is null, deleting the draft")
                    const { conversationId, userId } = data;
                    message = await conversationService.deleteDraft({ userId, conversationId: [conversationId] })
                }
                else {
                    logger.debug("Call for the update of draft")
                    message = await conversationService.updateDraft(data)
                }

                logger.info('Mediator: Exiting updateDraft function');
                return message;

            } catch (error) {
                logger.error(`Mediator: Update draft failed: ${error}`);
                throw error;
            }
        },

        async deleteDraft(data) {
            logger.info('conversation.mediator: deleteDraft started')
            try {
                const message = await conversationService.deleteDraft(data)
                logger.info('conversation.mediator: deleteDraft ended')
                return message;
            } catch (error) {
                logger.error(`Delete draft failed: ${error}`);
                throw error;
            }
        },

        async createSaved(data) {
            logger.info('Mediator: Entering createSaved function');
            try {
                const message = await conversationService.createSaved(data)
                logger.info('Mediator: Exiting createSaved function');
                return message;
            } catch (error) {
                logger.error(`Mediator: Create Saved failed: ${error}`);
                throw error;
            }
        },

        async updateSaved(userId, data) {
            logger.info('Mediator: Entering updateSaved function');
            try {
                const message = await conversationService.updateSaved(userId, data)
                logger.info('Mediator: Exiting updateSaved function');
                return message;
            } catch (error) {
                logger.error(`Mediator: Update Saved failed: ${error}`);
                throw error;
            }
        },

        async deleteSaved(data) {
            logger.info('Mediator: Entering deleteSaved function');
            try {
                const message = await conversationService.deleteSaved(data)
                logger.info('Mediator: Exiting deleteSaved function');
                return message;
            } catch (error) {
                logger.error(`Mediator: Delete Saved failed: ${error}`);
                throw error;
            }
        },


        // filter can contains conversationId or convsersationId + filter
        async getConversations(userId, filter) {
            logger.info('Mediator: Entering getConversations function');
            try {
                const advanceSearchFields = ['advanceSearchField', 'fromDate', 'toDate']

                if (!advanceSearchFields.every(field => !filter[field]) && !advanceSearchFields.every(field => filter[field])) throw new Error('Advance search needs complete fields')

                const messages = await conversationService.getConversations(userId, filter)
                logger.info('Mediator: Exiting getConversations function');
                return messages;
            } catch (error) {
                logger.error(`Mediator: Get Conversation failed: ${error}`);
                throw error;
            }
        },
        async getSocketByUserId(userId) {
            const io = container.resolve('io');
            const { cache } = container.resolve('cache');
            const socketId = await cache.get(`user:${userId}:socket`);
            if (socketId) {
                return io.sockets.sockets.get(socketId);
            }
            return null;
        },
        async createConversation(userId, data) {
            logger.info('Mediator: Entering createConversation function');
            try {
                const { type: chatType, members } = data;
                if (!members?.length && chatType !== 'ideation') throw new Error('Members required to create chat of type other than ideation')

                console.log("Create a Set of member IDs for uniqueness")
                const memberIds = new Set(Array.isArray(members) ? members.map(m => m.id) : []);
                // Add the current user to the set
                memberIds.add(userId);
                memberIds.add(process.env.ORA_USER_ID);
                memberIds.add(process.env.AI_USER_ID);

                // Convert back to array of objects with id property
                const uniqueMembers = Array.from(memberIds).map(id => ({ id }));

                // Update the data object with unique members
                const updatedData = { ...data, members: uniqueMembers };
                const conversation = await conversationService.createConversation(userId, updatedData)

                logger.info('Mediator: Emitting new conversation to members');
                const io = container.resolve('io');

                const { id, type: conversationType, title, description, createdAt, lastMessageAt, createdBy, toggle, public, organizationId, imageUrl } = conversation;
                const payload = { id, type: conversationType, title, description, toggle, public, createdAt, createdBy, lastMessageAt, organizationId, imageUrl, lastMessage: '', lastMessageAttachmentsCount: 0, unreadCount: 0, membersCount: uniqueMembers.length, lastMessageAttachmentsType: "", drafts: null, pinMessages: [] };
                const recipients = uniqueMembers;

                // Add each recipient to the conversation room
                for (const m of recipients) {
                    if (m && m.id) {
                        try {
                            logger.debug(`Joining the user ${m.id} to the conversation ${id}`)
                            // Emit the new conversation notification
                            io.to(`user:${m.id}`).emit('service:new-conversation', { conversationId: id });
                            io.to(`user:${m.id}`).emit('service:home-update', payload);
                        } catch (emitErr) {
                            logger.error(`Failed to process user ${m.id} for conversation ${id}`, emitErr);
                        }
                    }
                }

                logger.info('Mediator: Exiting createConversation function');
                return conversation;
            } catch (error) {
                logger.error(`Mediator: Create Conversation failed: ${error}`);
                throw error;
            }
        },

        async updateConversation(userId, data) {
            logger.info('Mediator: Entering updateConversation function');
            try {
                const conversation = await conversationService.updateConversation(userId, data)
                logger.info('Mediator: Exiting updateConversation function');
                return conversation;
            } catch (error) {
                logger.error(`Mediator: Update Conversation failed: ${error}`);
                throw error;
            }
        },

        async getMembers(filter) {
            logger.info('Mediator: Entering getMembers function');
            try {
                const members = await conversationService.getMembers(filter)
                logger.info('Mediator: Exiting getMembers function');
                return members;
            } catch (error) {
                logger.error(`Mediator: Get Conversation failed: ${error}`);
                throw error;
            }
        },

        async getHomePage(userId, data) {
            logger.info('Mediator: Entering getHomePage function');
            try {
                const homeData = await conversationService.getHomePage(userId, data)

                if (data.filter === 'saved') {
                    // const msgMetas = await conversationService.getMessageMetaInBulk({
                    //     messages: homeData.result
                    // });
                    // // Build a dictionary for quick lookup
                    // const metaMap = new Map(msgMetas.map(meta => [meta.id, meta]));
                    // // Merge each message with its corresponding meta
                    // homeData.result = homeData.result.map(message => ({
                    //     ...message,
                    //     metaData: metaMap.get(message.id) || { unmatched: true }
                    // }));
                    homeData.result = await conversationStrategy.associateMessageMetas({ messages: homeData.result });
                }

                logger.info('Mediator: Exiting getHomePage function');
                return homeData;

            } catch (error) {
                logger.error(`Mediator: Get home info failed: ${error}`);
                throw error;
            }
        },

        async createEmoji(data) {
            logger.info('Mediator: Entering createEmoji function');
            try {
                const result = await conversationService.createEmoji(data);
                logger.info('Mediator: Exiting createEmoji function');
                return result
            } catch (error) {
                logger.error(`Mediator: Craete Emoji failed: ${error}`);
                throw error;
            }
        },

        async getEmojis(data = {}) {
            logger.info('Mediator: Entering getEmojis function');
            try {
                const result = await conversationService.getEmojis(data);
                logger.info('Mediator: Exiting getEmojis function');
                return result
            } catch (error) {
                logger.error(`Mediator: Get Emojis failed: ${error}`);
                throw error;
            }
        },

        async associateMessage(userId, data) {
            logger.info('Mediator: Entering associateMessage function');
            try {
                const { associationType, messageId, emoji, conversationId } = data;
                if (associationType === 'reaction') data.userId = userId;
                const result = await conversationService.associateMessage(userId, data);

                // Additional operation for emoji reactions
                if (emoji && associationType === 'reaction') {
                    // Retrieve emoji details
                    const emojiData = await conversationService.getEmojis({ id: emoji });

                    if (!emojiData) {
                        logger.warn('No corresponding emoji found');
                    } else {
                        // Resolve io and get user details
                        const io = container.resolve('io');
                        const user = await userService.getUserById(userId);
                        const { id, displayName, avatarUrl } = user || user.toJSON();

                        // Broadcast the reaction event
                        io.to(conversationId).emit('service:reaction', {
                            conversationId,
                            symbol: emojiData.symbol,
                            messageId,
                            user: {
                                id,
                                displayName,
                                avatarUrl
                            }
                        });
                    }
                }

                logger.info('Mediator: Exiting associateMessage function');
                return result;
            } catch (error) {
                logger.error(`Mediator: Associate message failed: ${error}`);
                throw error;
            }
        },

        async getMedia(userId, data) {
            logger.info('Mediator: Entering getMedia function');
            try {
                const result = await conversationService.getMedia(userId, data);
                logger.info('Mediator: Exiting getMedia function');
                return result;
            } catch (error) {
                logger.error(`Mediator: Get media failed: ${error}`);
                throw error;
            }
        },

        async createIdeationMessage(userId, data) {
            logger.info('Mediator: Entering createIdeationMessage function');

            const { organizationId, conversationId, parentMessageId, io } = data;
            const { AI_USER_ID, AI_DISPLAY_NAME, AI_MESSAGE_PROCESSING_LIMIT } = process.env;
            let parentMessage = null;

            logger.debug('Mediator: checking if the provided conversation is ideation or not along with fetching it details')
            // checking if the provided conversation is ideation or not along with fetching it details
            const result = await conversationService.getConversations(userId, { organizationId, conversationId, type: 'ideation' })
            if (result.conversations.length <= 0) throw new Error('No conversation found against the given id')

            logger.debug("Mediator: persisting the user's current message")
            // const msgResult = await conversationService.getMessages(userId, { ...data, limit: AI_MESSAGE_PROCESSING_LIMIT || null, offset: 0, type: null, sortedBy: '-sentAt' })

            // const messages = [...msgResult?.result]

            logger.warn('Mediator: Message is not sent to Arcana')
            // removed sending message to Arcana as instructed
            let message;
            if (data.content) {
                message = await conversationService.createMessage(userId, { ...data, senderId: userId })
                // const msgMeta = await conversationService.createMessage(userId, { ...data, senderId: userId })
                // await publishToRabbit('events', 'service.message', { ...msgMeta.toJSON(), toggle, sender, organizationId })
                // messages.push({ ...msgMeta?.toJSON(), sender })
            }

            logger.debug('Fetching the sender')
            const user = await userService.getUserById(userId)
            logger.debug('Fetching the toggle state of the conversation')
            const { toggle } = await conversationService.getToggle({ conversationId })

            if (parentMessageId) {
                logger.debug('Fetching the parent message')
                const rawData = await conversationService.getMessages(userId, { organizationId, messageId: parentMessageId })
                const rawParent = rawData?.result?.[0]
                parentMessage = { ...rawParent, attachmentLength: rawParent?.attachments?.length || 0 }
            }

            logger.debug('Preparing the payload')
            const payloadToSend = message ? {
                ...message.toJSON(),
                parentMessage,
                senderId: userId,
                sender: { id: userId, displayName: user.displayName, avatarUrl: user.avatarUrl }
            } : {
                conversationId,
                organizationId,
                parentMessage,
                content: '',
                senderId: userId,
                sender: { id: userId, displayName: user.displayName, avatarUrl: user.avatarUrl }
            };

            logger.debug('Pushing into queues')
            const { publishToRabbit } = queue
            const correlationId = await generateCorrelationIdAndStoreMeta({
                organizationId,
                conversationId,
                userId,
                purpose: 'ideation'
            });
            await publishToRabbit('events', 'service.message', {
                purpose: 'provide_ideation',
                data: {
                    eventName: 'service:ideation-message',
                    conversationId,
                    organizationId,
                    userId,
                    correlationId,
                    message: payloadToSend
                }
            });

            // Broadcast the notification message in the same way as createMessage
            await publishToRabbit('events', 'service:notification.message', { ...payloadToSend, organizationId });

            // const finalResponse = await mediator.generateAiResponse({ eventName: 'service:ideation-message', conversation: result?.conversations?.[0], organizationId, userId, aiInitialMessage, io })

            // //generating AI responses
            // const { title, description } = result.conversations[0];

            // io.to(conversationId).emit('service:ideation-message', { ...aiInitialMessage.toJSON(), senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })

            // const { generateAIResponse } = aiStrategy;
            // const finalResponse = await generateAIResponse({ title, description, messages, io, msgMeta: aiInitialMessage?.toJSON(), responseModel: process.env.CURRENT_MODEL || 'deepSeek' })

            // logger.debug('Mediator: Saving the update message content in the database')
            // await conversationService.updateMessage(AI_USER_ID, aiInitialMessage.id, { content: finalResponse?.content, conversationId })
            // removed sending message to Arcana as instructed
            // await publishToRabbit('events', 'service.message', { ...finalResponse, toggle, organizationId, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } })

            logger.info('Mediator: Exiting createIdeationMessage function');
            return { message: 'In process', senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } };

        },

        async summarizeChat(userId, data) {
            logger.info('Mediator: Entering summarizeChat function');

            const { organizationId, conversationId, io, fromDate, toDate } = data;
            const { AI_USER_ID, AI_DISPLAY_NAME, AI_MESSAGE_PROCESSING_LIMIT } = process.env;

            const result = await conversationService.getConversations(userId, { organizationId, conversationId, type: '' })
            if (result.conversations.length <= 0) throw new Error('No conversation found against the given id')
            logger.debug('Mediator: Conversation found')

            const advanceSearchParam = { fromDate: null, toDate: null }
            if (fromDate && toDate) Object.entries({ fromDate, toDate }).forEach(([key, value]) => advanceSearchParam[key] = value)

            logger.debug("Pushing to the queue for AI response")
            const { publishToRabbit } = queue;
            const correlationId = await generateCorrelationIdAndStoreMeta({
                organizationId,
                conversationId,
                userId,
                purpose: 'summary',
                advanceSearchParam
            });
            await publishToRabbit('events', 'service.message', {
                purpose: 'provide_summary',
                data: {
                    eventName: 'service:summary-message',
                    purpose: 'summary',
                    conversationId,
                    organizationId,
                    userId,
                    advanceSearchParam,
                    correlationId
                }
            });
            // logger.debug('Calling the AI function')
            // const finalResponse = await mediator.generateAiResponse({ eventName: 'service:summary-message', purpose: 'summary', conversation: result?.conversations?.[0], organizationId, userId, advanceSearchParam, aiInitialMessage, io })

            // const msgResult = await conversationService.getMessages(userId, { ...data, limit: AI_MESSAGE_PROCESSING_LIMIT || null, offset: 0, type: null, sortedBy: '-sentAt' })
            // const messages = [...msgResult?.result]

            // //generating AI responses
            // const { title, description } = result.conversations[0];
            // const aiInitialMessage = {
            //     conversationId,
            //     id: null,
            //     senderId: AI_USER_ID,
            //     sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME }
            // }

            // logger.debug('Mediator: Broadcasting the first message')
            // io.to(conversationId).emit('service:summary-message', aiInitialMessage)

            // const { generateAIResponse } = aiStrategy;
            // const finalResponse = await generateAIResponse({ title, description, messages, io, msgMeta: aiInitialMessage, purpose: 'summary', responseModel: process.env.CURRENT_MODEL || 'deepSeek', advanceSearchParam })

            logger.info('Mediator: Exiting summarizeChat function');
            return { message: 'In process', senderId: AI_USER_ID, sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME } };

        },

        async createNewAdmin(userId, data) {
            logger.info('Mediator: Entering createNewAdmin function');
            try {
                const result = await conversationService.createNewAdmin(userId, data);
                logger.info('Mediator: Exiting createNewAdmin function');
                return result
            } catch (error) {
                logger.error(`Mediator: Create new admin failed: ${error}`);
                throw error;
            }
        },

        async removeAdmin(userId, data) {
            logger.info('Mediator: Entering removeAdmin function');
            try {
                const result = await conversationService.removeAdmin(userId, data);
                logger.info('Mediator: Exiting removeAdmin function');
                return result
            } catch (error) {
                logger.error(`Mediator: Dismiss an admin failed: ${error}`);
                throw error;
            }
        },

        async removeMember(userId, data) {
            logger.info('Mediator: Entering removeMember function');
            try {
                logger.debug('Checking if the user is not ITY or ORA')
                if ([process.env.AI_USER_ID, process.env.ORA_USER_ID].includes(data.memberId)) {
                    logger.error('Cannot remove ITY or ORA')
                    throw new Error('Cannot remove ITY or ORA')
                }
                const result = await conversationService.removeMember(userId, data);
                logger.info('Mediator: Exiting removeMember function');
                return result
            } catch (error) {
                logger.error(`Mediator: Member remove failed: ${error}`);
                throw error;
            }
        },

        async leaveConversation(userId, data) {
            logger.info('Mediator: Entering leaveConversation function');
            try {
                const result = await conversationService.leaveConversation(userId, data)
                logger.info('Mediator: Exiting leaveConversation function');
                return result;
            } catch (error) {
                logger.error(`Mediator: Leave conversation failed: ${error}`);
                throw error;
            }
        },

        async getConversationDetails(userId, data) {
            logger.info('Mediator: Entering getConversationDetails function');
            try {
                const result = await conversationService.getConversationDetails(userId, data);
                logger.info('Mediator: Exiting getConversationDetails function');
                return result
            } catch (error) {
                logger.error(`Mediator: Failed to get conversation ${error}`)
                throw error;
            }
        },

        async getMessageMeta(userId, data) {
            logger.info('Mediator: Entering getMessageMeta function');
            try {
                const result = await conversationService.getMessageMeta(userId, data);
                logger.info('Mediator: Exiting getMessageMeta function');
                return result
            } catch (error) {
                logger.error(`Mediator: Failed to get the message meta ${error}`)
                throw error;
            }
        },

        async handleHeartBeat(userId, data) {
            logger.info('conversation.mediator: handleHeartBeat started')
            const conversationId = data.conversationId;

            const { cache } = container.resolve('cache');
            const cacheKey = `conversation:${conversationId}:incomingBeats`;
            logger.debug('Adding the user to the conversation beats')
            await cache.addSet(cacheKey, [userId], process.env.BEAT_TTL || 1)
            logger.info('conversation.mediator: handleHeartBeat ended')
        },

        async getVectorMessages(params) {
            logger.info('conversation.mediator: getVectorMessages started')
            const { conversationId, content } = params;

            if (!conversationId || !content) {
                logger.error('Invalid parameters. Both conversationId and content are required.');
                throw new Error('Invalid parameters. Both conversationId and content are required.');
            }

            try {
                logger.debug('Getting OpenAI SDK instance from aiStrategy');
                const { getSdk } = aiStrategy;
                const openai = await getSdk('openAi');

                logger.debug(`Creating embedding for content in conversation: ${conversationId}`);
                const embeddingResponse = await openai.embeddings.create({
                    model: process.env.EMBEDDING_MODEL || 'text-embedding-3-small',
                    input: content,
                });

                const embedding = embeddingResponse.data[0].embedding;
                logger.debug(`Successfully created embedding with dimensions: ${embedding.length}`);


                // Access the database from container

                const { getDatabase } = container.resolve('database');
                const sequelize = getDatabase();

                logger.debug('Running vector similarity search query for messages');
                const vectorQuery = `
                    SELECT metadata ->>'content' AS text
                    FROM vectors
                    WHERE metadata->>'conversationId' = :conversationId
                    ORDER BY embedding <=> :embedding::vector
                    LIMIT 15
                `;

                const relevantMessages = await sequelize.query(vectorQuery, {
                    replacements: {
                        conversationId,
                        embedding: JSON.stringify(embedding),
                    },
                    type: sequelize.QueryTypes.SELECT,
                    raw: true,
                });

                logger.debug(`Retrieved ${relevantMessages?.length || 0} relevant messages`);

                // Find the most relevant document
                logger.debug('Finding most relevant document');
                const docQuery = `
                    SELECT doc_id
                    FROM document_chunks
                    WHERE conversation_id = :conversationId
                    ORDER BY embedding <=> :embedding::vector
                    LIMIT 1
                `;

                const relevantDocResult = await sequelize.query(docQuery, {
                    replacements: {
                        conversationId,
                        embedding: JSON.stringify(embedding),
                    },
                    type: sequelize.QueryTypes.SELECT,
                    raw: true,
                });

                let documentChunks = [];

                // If a relevant document is found, retrieve all its chunks
                if (relevantDocResult && relevantDocResult.length > 0) {
                    const docId = relevantDocResult[0].doc_id;
                    logger.debug(`Found relevant document with ID: ${docId}, retrieving chunks`);

                    const chunksQuery = `
                        SELECT content
                        FROM document_chunks
                        WHERE conversation_id = :conversationId AND doc_id = :docId
                        ORDER BY chunk_index
                    `;

                    documentChunks = await sequelize.query(chunksQuery, {
                        replacements: {
                            conversationId,
                            docId,
                        },
                        type: sequelize.QueryTypes.SELECT,
                        raw: true,
                    });

                    logger.debug(`Retrieved ${documentChunks.length} chunks from document ${docId}`);
                }

                return {
                    conversationId,
                    relevantMessages,
                    documentChunks,
                };
            } catch (error) {
                logger.error(`Error in vector search: ${error.message}`);
                throw error;
            } finally {
                logger.info('conversation.mediator: getVectorMessages ended');
            }
        },

        async generateAiResponse(params) {
            logger.info('conversation.mediator: generateAiResponse started')
            const { eventName, ...other } = params;
            const { conversation, purpose, advanceSearchParam, userId, organizationId, aiInitialMessage } = other

            const io = container.resolve('io');
            if (!conversation) throw new Error("Conversation details not found")

            // //generating AI responses
            const { title, description } = other.conversation;
            // const aiInitialMessage = {
            //     conversationId,
            //     id: null,
            //     senderId: AI_USER_ID,
            //     sender: { id: AI_USER_ID, displayName: AI_DISPLAY_NAME }
            // }

            // const messages = await conversationService.getMessages(userId, { conversationId: conversation.id, organizationId, limit: process.env.AI_MESSAGE_PROCESSING_LIMIT || null, offset: 0, type: null, sortedBy: '-sentAt' })
            const messages = params.messages || await conversationService.getMessages(userId, { conversationId: conversation.id, organizationId, limit: process.env.AI_MESSAGE_PROCESSING_LIMIT || null, offset: 0, type: null, sortedBy: '-sentAt' })

            logger.debug('Mediator: Broadcasting the first message')
            if (eventName !== 'service:message') io.to(conversation.id).emit(eventName, other.aiInitialMessage)

            const { generateAIResponse } = aiStrategy;
            const finalResponse = await generateAIResponse({ title, description, messages: messages.result, io, msgMeta: aiInitialMessage, purpose, responseModel: process.env.CURRENT_MODEL || 'deepSeek', advanceSearchParam })

            logger.info('conversation.mediator: generateAiResponse ended')
            return finalResponse
        },

        async handleCrewResponse(msg) {
            logger.debug('Processing crew response ', JSON.stringify(msg));

            const { organizationId, conversationId, correlationId, content, last, parentMessageId } = msg;

            logger.debug(`Handling crew response for conversation ${conversationId} (correlation: ${correlationId})`);


            if (!conversationId) {
                logger.error('Missing conversation ID in crew response');
                throw new Error('conversation id not found');
            }
            if (!correlationId) {
                logger.error('Missing correlation ID in crew response');
                throw new Error('Corelation id not found');
            }

            logger.debug('Finding the AI user');
            const aiUser = await userService.getUserById(process.env.AI_USER_ID)
            const { id, displayName, avatarUrl } = aiUser || aiUser.toJSON();

            logger.debug('Emitting thinking stop event to conversation');
            const io = container.resolve('io');

            io.to(conversationId).emit('service:ity-thinking', { conversationId, thinking: false });
            io.to(conversationId).emit('service:ai-thinking', { conversationId, user: { id, displayName, avatarUrl }, thinking: false });

            const cache = container.resolve('cache').cache;
            const msgMeta = await cache.get(`${correlationId}:meta`);
            const aiUserId = process.env.AI_USER_ID;
            const aiDisplayName = process.env.AI_DISPLAY_NAME;
            let parentMessage = null;


            if (parentMessageId) {
                const rawData = await mediator.getMessages(aiUserId, { organizationId, messageId: parentMessageId })
                parentMessage = rawData?.result?.[0]
            }

            const actions = {
                'createAndBroadcast': async () => {
                    const result = await mediator.createMessage(aiUserId, { organizationId, senderId: aiUserId, forwarded: false, ...msg });
                    io.to(conversationId).emit('service:message', { ...msg, ...result, forwarded: false, senderId: aiUserId, sender: { id: aiUserId, displayName: aiDisplayName, avatarUrl }, parentMessage })
                    await cache.set(`${correlationId}:meta`, { id: result.id, conversationId: msg.conversationId, organizationId: msg.organizationId });
                },
                'broadcast': async () => {
                    io.to(conversationId).emit('service:message-update', { ...msg, ...msgMeta, forwarded: false, senderId: aiUserId, sender: { id: aiUserId, displayName: aiDisplayName, avatarUrl }, parentMessage })
                },
                'lastBroadcast': async () => {
                    const finalString = await cache.getStream(correlationId);
                    const fullResponse = finalString.map(([, fields]) => {
                        const i = fields.indexOf('content');
                        return fields[i + 1];
                    }).join('');

                    const msgMeta = await cache.get(`${correlationId}:meta`)
                    const { conversationId, id, organizationId } = msgMeta;
                    await mediator.updateMessage(process.env.AI_USER_ID, id, { content: fullResponse, organizationId, conversationId })
                    await cache.delete(`${correlationId}:meta`);
                    await cache.delete(correlationId);
                },
                'pass': () => { }

            }

            // if (!msgMeta) {
            //   const result = await conversationMediator.createMessage(aiUserId, { organizationId, senderId: aiUserId, forwarded: false, ...msg });
            //   io.to(conversationId).emit('service:message', { ...msg, id: result.id, forwarded: false, senderId: aiUserId })
            //   await cache.set(`${correlationId}:meta`, { id: result.id });
            // }
            // else io.to(conversationId).emit('service:message-update', { ...msg, ...msgMeta, forwarded: false, senderId: aiUserId })
            const actionType = msgMeta ? 'broadcast' : 'createAndBroadcast';
            logger.debug(`Executing crew response action: ${actionType}`);

            await actions[actionType]();

            logger.debug('Adding content to stream', {
                conversationId,
                correlationId,
                contentLength: content.length
            });

            await cache.addStream(correlationId, 'content', content);

            if (last) {
                logger.info('Processing final crew response message', {
                    conversationId,
                    correlationId
                });
            }

            await actions[last ? 'lastBroadcast' : 'pass']();

        },

        async handleTyping(userId, data) {
            logger.info('Mediator: Entering handleTyping function');
            try {
                const { conversationId, socket } = data;

                if (!conversationId) {
                    throw new Error('Conversation ID is required');
                }

                logger.debug('Fetching user details for typing event');
                const user = await userService.getUserById(userId);
                const { id, displayName, avatarUrl } = user;

                const io = container.resolve('io');

                logger.debug('User is typing, updating draft');
                console.table(user)
                // Update draft when user is typing
                await mediator.updateDraft({
                    userId,
                    ...data
                });

                logger.debug('Broadcasting typing event to conversation');
                // Broadcast typing event to conversation members
                socket.to(conversationId).emit('service:typing', {
                    conversationId,
                    user: { id, displayName, avatarUrl }
                });

                logger.info('Mediator: Exiting handleTyping function');
                return { success: true };
            } catch (error) {
                logger.error(`Mediator: Handle typing failed: ${error}`);
                throw error;
            }
        },

        async handleInternalProcessing(params) {
            logger.info('conversation.mediator: handle handleInternalProcessing started')
            const { purpose, data } = params;
            const { conversationId, organizationId, correlationId } = data;

            const io = container.resolve('io')

            // Validate correlationId is present in data
            if (!correlationId) {
                logger.error('Correlation ID is required in data property but not found');
                throw new Error('Correlation ID is required in data property');
            }

            // Validate correlationId and retrieve cached metadata
            let cachedMeta = null;

            const { cache } = container.resolve('cache');
            cachedMeta = await cache.get(`${correlationId}:meta`);

            if (cachedMeta) {
                logger.debug(`Retrieved cached metadata for correlation ID: ${correlationId}`, cachedMeta);

                // Validate conversationId from cache against request
                if (cachedMeta.conversationId !== conversationId) {
                    logger.warn(`ConversationId mismatch: cached=${cachedMeta.conversationId}, request=${conversationId}`);
                    throw new Error('ConversationId validation failed against cached metadata');
                }

                // Validate organizationId from cache against request
                if (cachedMeta.organizationId !== organizationId) {
                    logger.warn(`OrganizationId mismatch: cached=${cachedMeta.organizationId}, request=${organizationId}`);
                    throw new Error('OrganizationId validation failed against cached metadata');
                }
            } else {
                logger.warn(`No cached metadata found for correlation ID: ${correlationId}`);
            }

            logger.debug('Finding the AI user')
            const aiUser = await userService.getUserById(process.env.AI_USER_ID)
            const { id, displayName, avatarUrl } = aiUser.toJSON() || aiUser;

            logger.debug('Finding the details of the conversation')
            const convResult = await conversationService.getConversations(id, { organizationId, conversationId, type: '' })
            const conversation = convResult?.conversations?.[0]
            if (convResult.conversations.length <= 0) throw new Error('No conversation found against the given id')


            const actions = {
                'ai-chat-processing': async () => {
                    logger.info('conversation.mediator: handleInternalProcessing, in ai-chat-processing')
                    logger.debug('Creating initial AI message placeholder in database')

                    logger.debug('Finding the ora user ' + process.env.ORA_USER_ID);
                    const oraUser = await userService.getUserById(process.env.ORA_USER_ID)
                    const { id: oraUserId, displayName: oraDisplayName, avatarUrl: oraAvatarUrl } = oraUser.toJSON() || oraUser;

                    const msgMeta = await conversationService.createMessage(oraUserId, { conversationId, organizationId, forwarded: false, content: '', senderId: oraUserId })
                    const aiInitialMessage = { ...msgMeta.toJSON(), senderId: oraUserId, sender: { id: oraUserId, displayName: oraDisplayName, avatarUrl: oraAvatarUrl } }

                    logger.debug('Emitting thinking stopped event to the chat');
                    io.to(conversationId).emit('service:ai-thinking', { conversationId, user: { id: oraUserId, displayName: oraDisplayName, avatarUrl: oraAvatarUrl }, thinking: false })

                    // logger.debug('Fetching the parent message for context')
                    // const rawData = await conversationService.getMessages(id, { organizationId, messageId: data.messageId })
                    // const rawParent = rawData?.result?.[0]
                    // const parentMessage = { ...rawParent, attachmentLength: rawParent?.attachments?.length || 0 }

                    let aiResponse;
                    try {
                        // Check if new context structure is provided
                        if (data.context || data.recent_messages || data.relevant_messages || data.document) {
                            logger.debug('Using new context structure for AI chat processing')
                            logger.debug(`Context provided: ${!!data.context}, Recent messages: ${data.recent_messages?.length || 0}, Relevant messages: ${data.relevant_messages?.length || 0}, Document: ${!!data.document}`)

                            const { generateAIResponse } = aiStrategy;
                            const { title, description } = conversation;

                            aiResponse = await generateAIResponse({
                                title,
                                description,
                                context: data.context,
                                recent_messages: data.recent_messages,
                                relevant_messages: data.relevant_messages,
                                document: data.document,
                                io,
                                msgMeta: aiInitialMessage,
                                purpose: 'chat',
                                responseModel: process.env.CURRENT_MODEL || 'deepSeek',
                                vectorSearch: true
                            });
                        } else {
                            throw new Error('New context structure not provided, falling back to traditional approach');
                        }
                    } catch (error) {
                        logger.warn(`New context processing failed, falling back to traditional approach: ${error.message}`)
                        logger.debug('Retrieving messages using traditional approach for AI chat processing')

                        // Traditional fallback: get messages from database
                        const messageLimit = process.env.AI_MESSAGE_PROCESSING_LIMIT || null;
                        const messagesResult = await conversationService.getMessages(oraUserId, {
                            conversationId,
                            organizationId,
                            limit: messageLimit,
                            offset: 0,
                            type: null,
                            sortedBy: '-sentAt'
                        });

                        logger.debug(`Retrieved ${messagesResult.result?.length || 0} messages for traditional processing`)
                        aiResponse = await mediator.generateAiResponse({
                            ...data,
                            aiInitialMessage,
                            conversation,
                            messages: messagesResult.result
                        });
                    }


                    logger.debug('Broadcasting AI response to conversation participants')
                    io.to(conversationId).emit('service:message', {
                        conversationId,
                        correlationId,
                        ...aiResponse,
                        senderId: oraUserId,
                        sender: { id: oraUserId, displayName: oraDisplayName, avatarUrl: oraAvatarUrl }
                    })

                    logger.debug('Saving final AI response content to database')
                    await conversationService.updateMessage(oraUserId, msgMeta.id, { content: aiResponse?.content, conversationId })

                    // Clean up cached metadata after processing
                    if (data.correlationId && cachedMeta) {

                        const { cache } = container.resolve('cache');
                        await cache.delete(`${data.correlationId}:meta`);
                        logger.debug(`Cleaned up cached metadata for correlation ID: ${data.correlationId}`);
                    }

                    return aiResponse
                },
                'ideation-message': async () => {
                    logger.info('conversation.mediator: handleInternalProcessing, in ideation-message')
                    logger.debug('Creating initial AI message placeholder in database for ideation')

                    const msgMeta = await conversationService.createMessage(id, { conversationId, organizationId, forwarded: false, content: '', senderId: id })
                    const aiInitialMessage = { ...msgMeta.toJSON(), senderId: id, sender: { id, displayName, avatarUrl } }

                    let ideationResponse;
                    try {
                        // Check if new context structure is provided
                        if (data.context || data.recent_messages || data.relevant_messages || data.document) {
                            logger.debug('Using new context structure for ideation message processing')
                            logger.debug(`Context provided: ${!!data.context}, Recent messages: ${data.recent_messages?.length || 0}, Relevant messages: ${data.relevant_messages?.length || 0}, Document: ${!!data.document}`)

                            const { generateAIResponse } = aiStrategy;
                            const { title, description } = conversation;

                            ideationResponse = await generateAIResponse({
                                title,
                                description,
                                context: data.context,
                                recent_messages: data.recent_messages,
                                relevant_messages: data.relevant_messages,
                                document: data.document,
                                io,
                                msgMeta: aiInitialMessage,
                                purpose: 'ideation',
                                responseModel: process.env.CURRENT_MODEL || 'deepSeek',
                                vectorSearch: true
                            });
                        } else {
                            throw new Error('New context structure not provided, falling back to traditional approach');
                        }
                    } catch (error) {
                        logger.warn(`New context processing failed for ideation, falling back to traditional approach: ${error.message}`)
                        logger.debug('Retrieving messages using traditional approach for ideation processing')

                        // Traditional fallback: get messages from database
                        const messageLimit = process.env.AI_MESSAGE_PROCESSING_LIMIT || null;
                        const messagesResult = await conversationService.getMessages(id, {
                            conversationId,
                            organizationId,
                            limit: messageLimit,
                            offset: 0,
                            type: null,
                            sortedBy: '-sentAt'
                        });

                        logger.debug(`Retrieved ${messagesResult.result?.length || 0} messages for traditional ideation processing`)
                        ideationResponse = await mediator.generateAiResponse({
                            ...data,
                            aiInitialMessage,
                            conversation,
                            messages: messagesResult.result
                        });
                    }

                    logger.debug('Saving ideation response content to database')
                    await conversationService.updateMessage(id, msgMeta.id, { content: ideationResponse?.content, conversationId })

                    logger.debug('Broadcasting ideation final message to conversation participants')
                    io.to(conversationId).emit('service:ideation-final-message', { ...ideationResponse, senderId: id, sender: { id, displayName, avatarUrl } })

                    // Clean up cached metadata after processing
                    if (data.correlationId && cachedMeta) {

                        const { cache } = container.resolve('cache');
                        await cache.delete(`${data.correlationId}:meta`);
                        logger.debug(`Cleaned up cached metadata for correlation ID: ${data.correlationId}`);
                    }

                    return ideationResponse
                },
                'summary-message': async () => {
                    logger.info('conversation.mediator: handleInternalProcessing, in summary-message')
                    logger.debug('Creating initial AI message placeholder for summary')

                    // Use cached advanceSearchParam if available, otherwise fall back to data
                    const advanceSearchParam = cachedMeta?.advanceSearchParam || data.advanceSearchParam;
                    if (cachedMeta?.advanceSearchParam) {
                        logger.debug('Using cached advanceSearchParam for summary', cachedMeta.advanceSearchParam);
                    }

                    // const msgMeta = await conversationService.createMessage(id, { conversationId, organizationId, forwarded: false, content: '', senderId: id })
                    const aiInitialMessage = { conversationId, id: null, senderId: id, sender: { id, displayName, avatarUrl } }

                    let summaryResponse;
                    try {
                        // Check if new context structure is provided
                        if (data.context || data.recent_messages || data.relevant_messages || data.document) {
                            logger.debug('Using new context structure for summary message processing')
                            logger.debug(`Context provided: ${!!data.context}, Recent messages: ${data.recent_messages?.length || 0}, Relevant messages: ${data.relevant_messages?.length || 0}, Document: ${!!data.document}`)

                            const { generateAIResponse } = aiStrategy;
                            const { title, description } = conversation;

                            summaryResponse = await generateAIResponse({
                                title,
                                description,
                                context: data.context,
                                recent_messages: data.recent_messages,
                                relevant_messages: data.relevant_messages,
                                document: data.document,
                                io,
                                msgMeta: aiInitialMessage,
                                purpose: 'summary',
                                responseModel: process.env.CURRENT_MODEL || 'deepSeek',
                                advanceSearchParam,
                                vectorSearch: true
                            });
                        } else {
                            throw new Error('New context structure not provided, falling back to traditional approach');
                        }
                    } catch (error) {
                        logger.warn(`New context processing failed for summary, falling back to traditional approach: ${error.message}`)
                        logger.debug('Retrieving messages using traditional approach for summary processing')

                        // Traditional fallback: get messages from database
                        // const messageLimit = process.env.AI_MESSAGE_PROCESSING_LIMIT || null;
                        // const messagesResult = await conversationService.getMessages(id, {
                        //     conversationId,
                        //     organizationId,
                        //     limit: messageLimit,
                        //     offset: 0,
                        //     type: null,
                        //     sortedBy: '-sentAt'
                        // });

                        // logger.debug(`Retrieved ${messagesResult.result?.length || 0} messages for traditional summary processing`)
                        summaryResponse = await mediator.generateAiResponse({
                            ...data,
                            conversation,
                            purpose: 'summary',
                            advanceSearchParam
                        });
                    }

                    logger.debug('Broadcasting summary final message to conversation participants')
                    io.to(conversationId).emit('service:summary-final-message', { ...summaryResponse, senderId: id, sender: { id, displayName, avatarUrl } })

                    // Clean up cached metadata after processing
                    if (data.correlationId && cachedMeta) {

                        const { cache } = container.resolve('cache');
                        await cache.delete(`${data.correlationId}:meta`);
                        logger.debug(`Cleaned up cached metadata for correlation ID: ${data.correlationId}`);
                    }

                    return summaryResponse
                }
            }

            const result = await actions[purpose]()
            logger.info('conversation.mediator: handle handleInternalProcessing ended')
            return result;
        }

    }

    return mediator;

}

module.exports = { createConversationMediator }