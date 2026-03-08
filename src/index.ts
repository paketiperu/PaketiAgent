import express from 'express';
import { checkAndPromptCredentials, getEnv } from './config/env.js';
import webhookRouter from './bot/webhooks.js';

async function bootstrap() {
    try {
        // 1. Run Onboarding or validate env
        await checkAndPromptCredentials();

        // Environment is valid now
        const env = getEnv();

        // 2. Start Express Server (for webhooks/health)
        const app = express();
        app.use(express.json());

        // Register webhooks
        app.use('/api', webhookRouter);

        app.listen(env.PORT, () => {
            console.log(`🚀 PaketiAgent Server listening on port ${env.PORT}`);
        });

        // Server is now the only entry point

    } catch (error) {
        console.error('Fatal error during startup:', error);
        process.exit(1);
    }
}

// Start application
bootstrap();
