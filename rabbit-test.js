require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const amqp = require('amqplib');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function startConsumer() {
    const EXCHANGE_NAME = 'events';
    const EXCHANGE_TYPE = 'topic';
    const REQUEST_ROUTING_KEY = 'service.message';
    const RESPONSE_ROUTING_KEY = 'service.crew.message';

    try {
        console.log('connecting with', process.env.RABBITMQ_URL || 'amqp://localhost')
        const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost');
        const channel = await connection.createChannel();

        // Assert exchange
        await channel.assertExchange(EXCHANGE_NAME, EXCHANGE_TYPE, { durable: true });

        // Create a temporary queue or a named one if you prefer
        const { queue } = await channel.assertQueue('', { exclusive: true });

        // Bind queue to exchange with specific routing key pattern
        await channel.bindQueue(queue, EXCHANGE_NAME, REQUEST_ROUTING_KEY);

        console.log(` [*] Waiting for messages in queue: ${queue}`);

        // Consume messages
        channel.consume(queue, async (msg) => {
            if (msg !== null) {
                const incomingContent = msg.content.toString();
                const routingKey = msg.fields.routingKey;
                const corelationId = uuidv4()

                console.log(` [>] Received (${routingKey}):`, incomingContent);

                const { id, organizationId, parentMessageId, conversationId } = JSON.parse(incomingContent)
                // Modify the message (example: add timestamp)
                const modifiedContent = JSON.stringify({
                    organizationId,
                    parentMessageId,
                    conversationId,
                    senderId: 'b70d61eb-9f3d-4c3e-ba4a-31db5f5fc53f',
                    processedAt: new Date().toISOString(),
                    content: 'message from crew ',
                    corelationId,
                    last: false
                });

                // Publish modified message to the same exchange with a new routing key
                for (let i = 0; i < 9; i++) {
                    await sleep(1000);
                    channel.publish(EXCHANGE_NAME, RESPONSE_ROUTING_KEY, Buffer.from(modifiedContent));
                    channel.publish(EXCHANGE_NAME, RESPONSE_ROUTING_KEY, Buffer.from(modifiedContent));
                    console.log(` [<] Sent processed message to ${RESPONSE_ROUTING_KEY}`);
                }

                await sleep(1000);
                const lastContent = JSON.parse(modifiedContent)
                channel.publish(EXCHANGE_NAME, RESPONSE_ROUTING_KEY, Buffer.from(JSON.stringify({ ...lastContent, last: true })));
                console.log(` [<] Sent processed last message to ${RESPONSE_ROUTING_KEY}`);

                // Acknowledge the original message
                channel.ack(msg);
            }
        });
    } catch (error) {
        console.error('❌ Error in consumer:', error);
    }
}

startConsumer();
