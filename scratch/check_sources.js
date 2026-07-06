const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '../.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkSources() {
  const { data, error } = await supabase
    .from('current_affairs')
    .select('source');
    
  if (error) {
    console.error("Error fetching data:", error);
    return;
  }
  
  const sources = new Set(data.map(d => d.source));
  console.log("Unique sources in Supabase:");
  sources.forEach(s => console.log(`"${s}"`));
}

checkSources();
