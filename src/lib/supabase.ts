import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.warn('Supabase credentials are missing. Check your .env file.');
}

// Multi-Identity Partitioning Engine: Splits storage keys for simultaneous Student/Admin logins
const getPartitionKey = () => {
  if (typeof window === 'undefined') return 'prepassist-student-token';
  return window.location.pathname.startsWith('/admin') 
    ? 'prepassist-admin-token' 
    : 'prepassist-student-token';
};

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: getPartitionKey(),
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  }
});
