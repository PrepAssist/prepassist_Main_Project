
const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

async function checkUserCount() {
    const envPath = path.resolve(__dirname, '../prepassist-web-v2/.env.local');
    const envConfig = dotenv.parse(fs.readFileSync(envPath));
    const supabaseUrl = envConfig.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = envConfig.SUPABASE_SERVICE_ROLE_KEY;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { data: { users }, error } = await supabase.auth.admin.listUsers();
    
    if (error) {
        console.error("Error:", error);
    } else {
        console.log(`Found ${users.length} users in this batch.`);
    }
}

checkUserCount();
