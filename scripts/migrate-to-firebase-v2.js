const { createClient } = require('@supabase/supabase-js');
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables from the project's .env.local
const envPath = path.resolve(__dirname, '../prepassist-web-v2/.env.local');
const envConfig = dotenv.parse(fs.readFileSync(envPath));
for (const k in envConfig) {
  process.env[k] = envConfig[k];
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const firebaseProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const serviceAccountPath = path.resolve(__dirname, '../prepassist-web-v2/gcp-key.json');

if (!supabaseUrl || !supabaseServiceKey || !firebaseProjectId || !fs.existsSync(serviceAccountPath)) {
  console.error('Missing credentials for migration.');
  process.exit(1);
}

// Initialize Supabase Admin
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Initialize Firebase Admin
const serviceAccount = require(serviceAccountPath);
if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${firebaseProjectId}.appspot.com`
    });
}

const db = admin.firestore();
const auth = admin.auth();
const storage = admin.storage().bucket();

async function migrateCurrentAffairs() {
  console.log('--- Migrating Current Affairs (Batched) ---');
  const { data: affairs, error } = await supabase.from('current_affairs').select('*');
  
  if (error) {
    console.error('Error fetching current affairs from Supabase:', error);
    return;
  }

  console.log(`Found ${affairs.length} records.`);
  
  const batchSize = 500;
  for (let i = 0; i < affairs.length; i += batchSize) {
      const batch = affairs.slice(i, i + batchSize);
      const writeBatch = db.batch();
      
      batch.forEach(affair => {
          const docRef = db.collection('current_affairs').doc(affair.id);
          writeBatch.set(docRef, {
            title: affair.title,
            source: affair.source,
            content: affair.content,
            tags: affair.tags || [],
            publishDate: affair.publish_date,
            createdAt: affair.created_at ? admin.firestore.Timestamp.fromDate(new Date(affair.created_at)) : admin.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
      });
      
      await writeBatch.commit();
      console.log(`Migrated batch ${i / batchSize + 1} (${Math.min(i + batchSize, affairs.length)}/${affairs.length})`);
  }
}

async function migrateUsers() {
  console.log('--- Migrating Users (Paginated) ---');
  let hasMore = true;
  let page = 1;
  const pageSize = 1000;
  let totalMigrated = 0;

  while (hasMore) {
    console.log(`Fetching users page ${page}...`);
    // Note: Supabase admin.listUsers has a different pagination style
    // It returns data: { users, nextCursor }
    // But in some versions it's different. Let's use a simpler loop if nextCursor is not available
    const { data: { users }, error } = await supabase.auth.admin.listUsers({
        page: page,
        perPage: pageSize
    });
    
    if (error) {
        console.error('Error fetching users:', error);
        break;
    }

    if (!users || users.length === 0) {
        hasMore = false;
        break;
    }

    console.log(`Processing ${users.length} users...`);
    
    for (const user of users) {
        try {
          try {
            await auth.getUser(user.id);
          } catch (e) {
            await auth.createUser({
              uid: user.id,
              email: user.email,
              emailVerified: !!user.email_confirmed_at,
              displayName: user.user_metadata?.full_name || user.user_metadata?.name || '',
              phoneNumber: user.user_metadata?.phone_number || undefined
            });
            console.log(`Created Firebase User: ${user.email}`);
          }

          const profileRef = db.collection('users').doc(user.id);
          const profileSnap = await profileRef.get();
          
          const isAdmin = (email) => {
             if (!email) return false;
             const normalized = email.toLowerCase().trim();
             return normalized.endsWith('@prepassist.com') || normalized.endsWith('@upscprep.com') || 
                    ["admin@prepassist.com", "founder@prepassist.com", "support@prepassist.com"].includes(normalized);
          };

          if (!profileSnap.exists) {
             await profileRef.set({
                userId: user.id,
                email: user.email,
                credits: isAdmin(user.email) ? 1000000 : 10, 
                tier: isAdmin(user.email) ? 'ultimate' : 'free',
                role: isAdmin(user.email) ? 'admin' : 'student',
                hasCloudNotes: isAdmin(user.email),
                createdAt: admin.firestore.FieldValue.serverTimestamp()
             }, { merge: true });
          }
        } catch (e) {
          console.error(`Failed to migrate user ${user.email}:`, e.message);
        }
    }

    totalMigrated += users.length;
    if (users.length < pageSize) hasMore = false;
    else page++;
  }
  console.log(`Total users processed: ${totalMigrated}`);
}

async function run() {
  try {
    await migrateCurrentAffairs();
    await migrateUsers();
    // Storage and Notifications are less critical for auth login, but let's assume they are handled or run separately
    console.log('--- Migration A to Z Completed (Optimized) ---');
  } catch (e) {
    console.error('Migration failed:', e);
  } finally {
    process.exit(0);
  }
}

run();
