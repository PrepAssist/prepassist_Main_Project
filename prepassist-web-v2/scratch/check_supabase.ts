
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

async function checkSupabaseCounts() {
    const webEnvPath = path.resolve(process.cwd(), '.env.local');
    const webEnv = fs.existsSync(webEnvPath) ? dotenv.parse(fs.readFileSync(webEnvPath)) : {};
    
    const supabaseUrl = webEnv.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = webEnv.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
        console.error("Missing Supabase URL or Service Role Key");
        return;
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    const tables = ['reference_materials', 'knowledge_base', 'current_affairs'];
    
    console.log("Supabase Row Counts:");
    for (const table of tables) {
        const { count, error } = await supabase
            .from(table)
            .select('*', { count: 'exact', head: true });
        
        if (error) {
            console.error(`Error fetching count for ${table}:`, error.message);
        } else {
            console.log(`- ${table}: ${count} rows`);
        }
    }
}

checkSupabaseCounts();
