import { z } from 'zod';
import dotenv from 'dotenv';
import readline from 'readline';
import fs from 'fs';
import path from 'path';

// Load existing env vars if any
dotenv.config();

const envSchema = z.object({
    GOOGLE_SHEET_ID: z.string().min(1, 'Google Sheet ID is required'),
    GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().min(1).optional(),
    GOOGLE_PRIVATE_KEY: z.string().min(1).optional(),
    SUPABASE_URL: z.string().url('Must be a valid Supabase URL'),
    SUPABASE_KEY: z.string().min(1, 'Supabase API Key is required'),
    GROQ_API_KEY: z.string().min(1, 'Groq API Key is required'),
    META_ACCESS_TOKEN: z.string().min(1, 'Meta Graph API Access Token is required'),
    META_VERIFY_TOKEN: z.string().min(1, 'Meta Webhook Verify Token is required'),
    META_PHONE_ID: z.string().min(1, 'Meta WhatsApp Phone Number ID is required').optional(),
    PORT: z.string().default('3000'),
});

type EnvConfig = z.infer<typeof envSchema>;

let envConfig: EnvConfig;

export function getEnv(): EnvConfig {
    if (!envConfig) {
        const parsed = envSchema.safeParse(process.env);
        if (!parsed.success) {
            console.error('Environment validation failed:', parsed.error.format());
            process.exit(1);
        }
        envConfig = parsed.data;
    }
    return envConfig;
}

export async function checkAndPromptCredentials(): Promise<void> {
    const parsed = envSchema.safeParse(process.env);
    if (parsed.success) {
        envConfig = parsed.data;
        return;
    }

    console.log('\n--- PaketiAgent Onboarding ---');
    console.log('It looks like your .env file is missing or incomplete.\n');

    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    const question = (query: string): Promise<string> => new Promise((resolve) => rl.question(query, resolve));

    const newEnv: Record<string, string> = { ...process.env } as Record<string, string>;

    const askIfMissing = async (key: string, promptText: string) => {
        if (!newEnv[key]) {
            const answer = await question(`${promptText}: `);
            if (answer.trim()) {
                newEnv[key] = answer.trim();
            }
        }
    };

    await askIfMissing('GOOGLE_SHEET_ID', 'Enter your Google Sheet ID (from the URL)');
    await askIfMissing('SUPABASE_URL', 'Enter your Supabase URL');
    await askIfMissing('SUPABASE_KEY', 'Enter your Supabase Service API Key');
    await askIfMissing('GROQ_API_KEY', 'Enter your Groq API Key');
    await askIfMissing('META_ACCESS_TOKEN', 'Enter your Meta Graph API Access Token');
    await askIfMissing('META_VERIFY_TOKEN', 'Enter a string for your Meta Webhook Verify Token');
    await askIfMissing('META_PHONE_ID', 'Enter your WhatsApp Phone Number ID (leave blank if just FB/IG)');

    rl.close();

    // Validate the newly entered credentials
    const newParsed = envSchema.safeParse(newEnv);
    if (!newParsed.success) {
        console.error('\nCannot start without valid credentials. Please try again.');
        process.exit(1);
    }

    // Save to .env
    const envContent = Object.entries(newEnv)
        .filter(([key]) => Object.keys(envSchema.shape).includes(key))
        .map(([key, val]) => `${key}=${val}`)
        .join('\n');

    const envPath = path.resolve(process.cwd(), '.env');
    fs.writeFileSync(envPath, envContent + '\n', 'utf-8');
    console.log(`\nCredentials saved to ${envPath}. Proceeding to start services...\n`);

    // Reload env
    dotenv.config({ override: true });
    envConfig = newParsed.data;
}
