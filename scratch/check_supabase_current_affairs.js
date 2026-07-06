const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
    const todayStr = "2026-06-04";
    console.log(`Checking Supabase for articles published on today's date (${todayStr})...`);
    const { data, error, count } = await supabase
        .from('current_affairs')
        .select('*', { count: 'exact' })
        .eq('publish_date', todayStr);

    if (error) {
        console.error("Error fetching today's articles:", error);
    } else {
        console.log(`Total count in Supabase current_affairs for ${todayStr}: ${count}`);
        if (data && data.length > 0) {
            console.log("Titles of today's articles in Supabase:");
            data.forEach((item, idx) => {
                console.log(`${idx + 1}. [${item.source}] ${item.title}`);
            });
        } else {
            console.log("No articles found in Supabase for today.");
        }
    }
}

check();
