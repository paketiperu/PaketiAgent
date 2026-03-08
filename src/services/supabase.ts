import { createClient } from '@supabase/supabase-js';
import { getEnv } from '../config/env.js';

let supabaseClient: ReturnType<typeof createClient>;

export function getSupabase() {
    if (!supabaseClient) {
        const env = getEnv();
        supabaseClient = createClient(env.SUPABASE_URL, env.SUPABASE_KEY);
    }
    return supabaseClient;
}

export async function process_sale(productId: string, price: number, customerInfo: string): Promise<boolean> {
    const supabase = getSupabase();
    const { data, error } = await supabase
        .from('sales')
        .insert([
            { product_id: productId, price, customer_info: customerInfo, date: new Date().toISOString() }
        ] as any);

    if (error) {
        console.error('Failed to process sale in Supabase:', error);
        return false;
    }
    return true;
}

export async function getConversationHistory(userId: string): Promise<{ role: string; content: string }[]> {
    const supabase = getSupabase();
    const { data, error } = await supabase
        .from('chat_history')
        .select('role, content')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .limit(20); // Last 20 messages for context

    if (error || !data) {
        return [];
    }
    return data;
}

export async function saveMessage(userId: string, role: string, content: string): Promise<void> {
    const supabase = getSupabase();
    await supabase
        .from('chat_history')
        .insert([
            { user_id: userId, role, content, created_at: new Date().toISOString() }
        ] as any);
}
