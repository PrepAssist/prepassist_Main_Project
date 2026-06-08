const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
    console.log("Checking Supabase tables for notes...");
    
    const { count: kbCount, error: kbErr } = await supabase.from('knowledge_base').select('*', { count: 'exact', head: true });
    console.log(`knowledge_base table count: ${kbCount !== null ? kbCount : 'N/A'}`, kbErr ? kbErr.message : '');

    const { count: rmCount, error: rmErr } = await supabase.from('reference_materials').select('*', { count: 'exact', head: true });
    console.log(`reference_materials table count: ${rmCount !== null ? rmCount : 'N/A'}`, rmErr ? rmErr.message : '');

    const { count: notesCount, error: notesErr } = await supabase.from('notes').select('*', { count: 'exact', head: true });
    console.log(`notes table count: ${notesCount !== null ? notesCount : 'N/A'}`, notesErr ? notesErr.message : '');
}

check();
