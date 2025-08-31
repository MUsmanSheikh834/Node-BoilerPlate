const OpenAI = require('openai');
const { GoogleGenAI } = require("@google/genai");
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();

const events = {
    'chatUpdate': 'service:ideation-message-update',
    'summaryUpdate': 'service:summary-message-update'
}

const genOpenAiSdks = {
    'openAi': () => new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
    }),
    'gemini': () => new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        baseURL: 'https://api.deepseek.com',
    }),
    'deepSeek': () => new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
        baseURL: 'https://api.deepseek.com',
    })
}

const openAiSdks = {
    'openAi': null,
    'gemini': null,
    'deepSeek': null,
}

function getOpenAiInstance(forModel) {
    if (!genOpenAiSdks[forModel]) throw new Error("Got invalid model label " + forModel)
    else if (!openAiSdks[forModel]) openAiSdks[forModel] = genOpenAiSdks[forModel]();
    return openAiSdks[forModel];
}

function generateContext({ systemPrompt, messages, responseModel = 'openAi' }) {
    const buildContext = {
        'openAi': () => [
            { role: 'system', content: systemPrompt },
            ...messages.map(msg => {

                const role = msg.senderId === process.env.AI_USER_ID ? 'assistant' : 'user';
                const content = [{ type: role === 'user' ? 'input_text' : 'output_text', text: `@${msg.sender?.displayName || 'user'} [${msg.sentAt || msg.createdAt}]: ${msg.content}` }]
                const attachments = msg.attachments;

                const typeTag = {
                    'image': 'input_image',
                    'pdf': 'input_file'
                }

                const valueTag = {
                    'image': 'image_url',
                    'pdf': 'file_url'
                }

                if (role === 'user' && attachments?.length) attachments.forEach(ele => typeTag[ele.mediaCategory] && content.push({ type: typeTag[ele.mediaCategory], [valueTag[ele.mediaCategory]]: ele.storageUri }))

                return { role, content }
            })
        ],
        'gemini': () => [
            { role: 'system', content: systemPrompt },
            ...messages.map(msg => {

                const role = msg.senderId === process.env.AI_USER_ID ? 'assistant' : 'user';
                const content = [{ type: 'text', text: `@${msg.sender?.displayName || 'user'} [${msg.sentAt || msg.createdAt}]: ${msg.content}` }]
                // const attachments = msg.attachments;

                // if (role === 'user' && attachments?.length) attachments.forEach(ele => ele.mediaCategory === 'image' && content.push({ type: 'image_url', image_url: { url: ele.storageUri } }))
                return { role, content }
            })
        ],
        'deepSeek': () => [
            { role: 'system', content: systemPrompt },
            ...messages.map(msg => {
                const role = msg.senderId === process.env.AI_USER_ID ? 'assistant' : 'user';
                const content = `@${msg.sender?.displayName || 'user'} [${msg.sentAt || msg.createdAt}]: ${msg.content}`
                return { role, content }
            })
        ]
    }

    return buildContext[responseModel]()

}

async function openAiResponse({ io, messages, msgMeta, purpose = 'chat' }) {
    // Initialize OpenAI client with environment variables
    const openai = getOpenAiInstance('openAi')
    const model = process.env.OPENAI_MODEL || 'gpt-4o';
    const { conversationId } = msgMeta
    // Create streaming completion
    const stream = await openai.responses.create({
        model: model,
        input: messages,
        stream: true,
        temperature: 0.7,
    });

    let completeResponse = '';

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

    return completeResponse;

}

async function deepSeekResponse({ io, messages, msgMeta, purpose = 'chat' }) {
    const openai = getOpenAiInstance('deepSeek')
    const { conversationId } = msgMeta;

    const stream = await openai.chat.completions.create({
        messages,
        model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
        stream: true
    });

    let completeResponse = ''

    for await (const completion of stream) {
        const contentChunk = completion.choices[0].delta.content
        completeResponse += contentChunk
        // Emit streaming chunk via socket
        io.to(conversationId).emit(events[purpose + 'Update'], {
            ...msgMeta,
            content: contentChunk
        });
    }

    return completeResponse;
}

async function geminiResponse({ io, messages, msgMeta, purpose = 'chat' }) {

    const openai = getOpenAiInstance('gemini')
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const { conversationId } = msgMeta
    // Create streaming completion
    const stream = await openai.chat.completions.create({
        messages,
        model,
        stream: true
    });

    let completeResponse = ''

    for await (const completion of stream) {
        const contentChunk = completion.choices[0].delta.content
        completeResponse += contentChunk
        // Emit streaming chunk via socket
        io.to(conversationId).emit(events[purpose + 'Update'], {
            ...msgMeta,
            content: contentChunk
        });
    }

    return completeResponse;

}

const hitModel = {
    'openAi': openAiResponse,
    'deepSeek': deepSeekResponse,
    'gemini': geminiResponse
}

const generatePrompt = ({ purpose, advanceSearchParam }) => {
    const prompts = {

        'chat': process.env.CHAT_SPECIFIC_PROMPT || `Continue the conversation naturally and helpfully.`,
        'summary': process.env.SUMMARY_SPECIFIC_PROMPT || `You are an AI assistant that generates structured summaries of conversations. You will be given a conversation log with usernames, timestamps, and message content. Summarize the conversation in Markdown format with the following structure:
        
        Actionable Items: List all tasks or follow-ups clearly, mentioning usernames where necessary.
        
        Deadlines: Extract all explicit or implied deadlines with context.
        
        Ignored Scenarios: Identify any questions, requests, or discussion points that did not receive a follow-up.
        
        Topic-wise Breakdown: Organize the conversation into topics and provide concise summaries of what was discussed under each.
        
        Direct Questions: List all direct questions asked in the conversation, with the username of the person who asked them.
        
        Important Rules:
        
        Always use Markdown formatting.
        
        Mention usernames whenever assigning actionable items or questions.
        
        Keep the summary concise but detailed enough for quick understanding.
        
        If no information is found for a section (e.g., no deadlines mentioned), avoid that section
        
        Do not add extra commentary—only summarize what's present in the conversation.`
    }
    const primaryPrompt = prompts[purpose]

    if (purpose === 'summary') return primaryPrompt + ((advanceSearchParam?.fromDate !== null && advanceSearchParam?.toDate !== null) ? ` Analyze the whole chat but summarize within ${advanceSearchParam.fromDate} - ${advanceSearchParam.toDate}` : '')

    return primaryPrompt;
}

function createAiStrategy(container) {
    return {
        async generateAIResponse({
            title,
            description,
            messages = [],
            io,
            msgMeta,
            purpose = 'chat',
            responseModel = 'openAi',
            advanceSearchParam
        }) {
            const { conversationId, id } = msgMeta;
            try {
                // Construct system prompt based on conversation context
                const systemPrompt = this.constructSystemPrompt(title, description, messages, advanceSearchParam, purpose);

                // Prepare messages array for OpenAI API
                const apiMessages = generateContext({ systemPrompt, messages, responseModel })
                const content = await hitModel[responseModel]({ io, messages: apiMessages, msgMeta, purpose })

                // Create final response object
                const finalResponse = {
                    id,
                    conversationId,
                    ...msgMeta,
                    content
                };

                return finalResponse;

            } catch (error) {
                console.error('Error generating AI response:', error);
            }
        },


        constructSystemPrompt(title, description, messages, advanceSearchParam, purpose = 'chat') {
            let prompt = process.env.ASSISTANT_PROMPT || `You are an AI assistant engaging in a multi-user conversation`;

            if (title) {
                prompt += ` titled "${title}"`;
            }

            if (description) {
                prompt += `.\n\nConversation context: ${description}`;
            }

            if (messages.length === 0) {
                prompt += `\n\nThis is the start of a new conversation. Extend the idea shared in context.`;
            } else {
                prompt += (`\n\nThis conversation has ${messages.length} previous message${messages.length === 1 ? '' : 's'} in reverse order and in format @[username] [timestamp]: [content]. Give raw content only` + generatePrompt({ purpose, advanceSearchParam }));
            }

            prompt += `\n\n${process.env.ASSISTANT_PROMPT_END || 'Provide thoughtful, accurate, and engaging responses. Be concise but thorough when appropriate.'}`;

            return prompt;
        }
    }
}

module.exports = { createAiStrategy };
