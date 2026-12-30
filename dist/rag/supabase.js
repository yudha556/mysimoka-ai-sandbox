import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
let cachedClient = null;
export function getSupabaseClient() {
    if (cachedClient)
        return cachedClient;
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;
    if (!supabaseUrl || !supabaseSecretKey) {
        throw new Error('SUPABASE_URL dan SUPABASE_SECRET_KEY harus diisi di .env');
    }
    cachedClient = createClient(supabaseUrl, supabaseSecretKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
        realtime: {
            transport: WebSocket,
        },
    });
    return cachedClient;
}
