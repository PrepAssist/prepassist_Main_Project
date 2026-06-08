const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '../.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkSupabase() {
  console.log("Checking Supabase current_affairs table...");
  const { data, error, count } = await supabase
    .from('current_affairs')
    .select('*', { count: 'exact', head: true });
    
  if (error) {
    console.error("Error fetching count:", error);
    return;
  }
  console.log(`Total records in Supabase: ${count}`);

  const { data: sample, error: sampleError } = await supabase
    .from('current_affairs')
    .select('*')
    .limit(1);

  if (sampleError) {
    console.error("Error fetching sample:", sampleError);
  } else {
    console.log("Sample record:", sample[0]);
  }
}

checkSupabase();
