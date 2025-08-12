const OpenAI = require('openai');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

const events = {
    'chatUpdate': 'service:ideation-message-update',
    'summaryUpdate': 'service:summary-update'
}

async function generateAIResponse({
    title,
    description,
    messages = [],
    io,
    msgMeta,
    purpose = 'chat'
}) {
    const { conversationId, id } = msgMeta;
    try {
        // Initialize OpenAI client with environment variables
        const openai = new OpenAI({
            apiKey: process.env.OPENAI_API_KEY,
        });

        const model = process.env.OPENAI_MODEL || 'gpt-4o';

        // Construct system prompt based on conversation context
        const systemPrompt = constructSystemPrompt(title, description, messages, purpose);

        // Prepare messages array for OpenAI API
        const apiMessages = [
            { role: 'system', content: systemPrompt },
            ...messages.map(msg => {

                const role = msg.senderId === process.env.AI_USER_ID ? 'system' : 'user';
                const content = [{ type: 'input_text', text: msg.content }]
                const attachments = msg.attachments;

                if (role === 'user' && attachments?.length) attachments.forEach(ele => ele.mediaCategory === 'image' && content.push({ type: 'input_image', image_url: ele.storageUri }))

                return { role, content }
            })
        ];

        // Create streaming completion
        const stream = await openai.responses.create({
            model: model,
            input: apiMessages,
            stream: true,
            temperature: 0.7,
        });

        let completeResponse = '';
        let chunkIndex = 0;

        // Process streaming response
        for await (const chunk of stream) {

            const delta = chunk.delta

            if (delta) {
                const contentChunk = delta;
                completeResponse += contentChunk;

                // Emit streaming chunk via socket
                io.to(conversationId).emit(events[purpose + 'Update'], {
                    ...msgMeta,
                    content: contentChunk
                });
            }

            // Handle completion
            if (chunk?.choices?.[0]?.finish_reason === 'stop') {
                break;
            }
        }

        // Create final response object
        const finalResponse = {
            id,
            conversationId,
            ...msgMeta,
            content: completeResponse,
        };

        return finalResponse;

    } catch (error) {
        console.error('Error generating AI response:', error);
    }
}

const generatePrompt = {
    'chat': `Continue the conversation naturally and helpfully.`,
    'summary': `Analyze and summarize the whole chat`
}

function constructSystemPrompt(title, description, messages, purpose = 'chat') {
    let prompt = process.env.ASSISTANT_PROMPT || `You are an AI assistant engaging in a conversation`;

    if (title) {
        prompt += ` titled "${title}"`;
    }

    if (description) {
        prompt += `.\n\nConversation context: ${description}`;
    }

    if (messages.length === 0) {
        prompt += `\n\nThis is the start of a new conversation. Extend the idea shared in context.`;
    } else {
        prompt += (`\n\nThis conversation has ${messages.length} previous message${messages.length === 1 ? '' : 's'} in reverse order.` + generatePrompt[purpose]);
    }

    prompt += `\n\n${process.env.ASSISTANT_PROMPT_END || 'Provide thoughtful, accurate, and engaging responses. Be concise but thorough when appropriate.'}`;

    return prompt;
}

function createMessageMeta({ userId, conversationId, role }) {
    return {
        id: uuidv4(),
        userId,
        conversationId,
        role,
        timestamp: new Date().toISOString(),
        status: 'generating'
    };
}

module.exports = {
    generateAIResponse,
    constructSystemPrompt,
    createMessageMeta
};
