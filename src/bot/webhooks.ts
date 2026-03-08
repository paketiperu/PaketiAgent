import { Router, Request, Response } from 'express';
import { chatWithAgent } from '../services/groq.js';
import { getConversationHistory, saveMessage } from '../services/supabase.js';
import axios from 'axios';
import { getEnv } from '../config/env.js';

const webhookRouter = Router();

webhookRouter.get('/health', (req: Request, res: Response) => {
    res.status(200).json({ status: 'OK', message: 'PaketiAgent is running' });
});

// Meta webhook verification example
webhookRouter.get('/webhook/meta', (req: Request, res: Response) => {
    const env = getEnv();
    const verify_token = env.META_VERIFY_TOKEN;
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode && token) {
        if (mode === 'subscribe' && token === verify_token) {
            console.log('WEBHOOK_VERIFIED');
            res.status(200).send(challenge);
        } else {
            res.sendStatus(403);
        }
    } else {
        res.sendStatus(403);
    }
});

// Meta webhook event reception (WhatsApp/FB/IG)
webhookRouter.post('/webhook/meta', async (req: Request, res: Response): Promise<void> => {
    const body = req.body;

    console.log('--- Incoming Webhook ---');
    console.log(JSON.stringify(body, null, 2));

    if (body.object) {
        // Very simplified example of handling an incoming webhook text message from Meta
        // The exact payload structure depends on whether it's WA, Messenger, or IG.

        // Attempt to find a message (WhatsApp style payload example)
        const entry = body.entry?.[0];
        const changes = entry?.changes?.[0];
        const value = changes?.value;
        const messages = value?.messages;

        if (messages && messages[0]) {
            const message = messages[0];
            const from = message.from; // Sender ID (phone number)
            const text = message.text?.body;

            if (text && from) {
                const history = await getConversationHistory('meta_' + from);
                const { respuesta, systemContext } = await chatWithAgent(text, history);

                await saveMessage('meta_' + from, 'user', text);
                await saveMessage('meta_' + from, 'assistant', respuesta + (systemContext ? `\n(Internal Note: ${systemContext})` : ''));

                // Send response back using Meta Graph API (assuming WhatsApp API format)
                const env = getEnv();
                if (env.META_PHONE_ID && env.META_ACCESS_TOKEN) {
                    try {
                        await axios.post(
                            `https://graph.facebook.com/v18.0/${env.META_PHONE_ID}/messages`,
                            {
                                messaging_product: 'whatsapp',
                                to: from,
                                text: { body: respuesta }
                            },
                            {
                                headers: {
                                    Authorization: `Bearer ${env.META_ACCESS_TOKEN}`,
                                    'Content-Type': 'application/json'
                                }
                            }
                        );
                        console.log(`Replied to Meta (${from}) via WhatsApp API.`);
                    } catch (error: any) {
                        console.error('Error sending message to Meta:', error?.response?.data || error.message);
                    }
                } else {
                    console.log(`[Simulation] Replied to Meta (${from}): ${respuesta}`);
                }
            }
        }

        res.status(200).send('EVENT_RECEIVED');
        return;
    } else {
        res.sendStatus(404);
    }
});

export default webhookRouter;
