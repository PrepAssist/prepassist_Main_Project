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
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${firebaseProjectId}.appspot.com`
});


const db = admin.firestore();
const auth = admin.auth();
const storage = admin.storage().bucket();

async function migrateCurrentAffairs() {
  console.log('--- Migrating Current Affairs ---');
  const { data: affairs, error } = await supabase.from('current_affairs').select('*');
  
  if (error) {
    console.error('Error fetching current affairs from Supabase:', error);
    return;
  }

  console.log(`Found ${affairs.length} records.`);
  
  for (const affair of affairs) {
    try {
      await db.collection('current_affairs').doc(affair.id).set({
        title: affair.title,
        source: affair.source,
        content: affair.content,
        tags: affair.tags || [],
        publishDate: affair.publish_date,
        createdAt: affair.created_at ? admin.firestore.Timestamp.fromDate(new Date(affair.created_at)) : admin.firestore.FieldValue.serverTimestamp()
      });
      console.log(`Migrated Current Affair: ${affair.title}`);
    } catch (e) {
      console.error(`Failed to migrate current affair ${affair.id}:`, e.message);
    }
  }
}

async function migrateUsers() {
  console.log('--- Migrating Users ---');
  const { data: { users }, error } = await supabase.auth.admin.listUsers();
  
  if (error) {
    console.error('Error fetching users from Supabase:', error);
    return;
  }

  console.log(`Found ${users.length} users.`);
  
  for (const user of users) {
    try {
      // Check if user already exists in Firebase
      try {
        await auth.getUser(user.id);
        console.log(`User ${user.email} already exists in Firebase. Skipping Auth migration but checking profile...`);
      } catch (e) {
        // Create user in Firebase Auth
        await auth.createUser({
          uid: user.id,
          email: user.email,
          emailVerified: !!user.email_confirmed_at,
          displayName: user.user_metadata?.full_name || user.user_metadata?.name || '',
          phoneNumber: user.user_metadata?.phone_number || undefined
        });
        console.log(`Created Firebase User: ${user.email}`);
      }

      // Sync Profile to Firestore if missing or update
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
         });
         console.log(`Initialized Firestore profile for ${user.email} (Role: ${isAdmin(user.email) ? 'admin' : 'student'})`);
      } else if (isAdmin(user.email) && profileSnap.data().role !== 'admin') {
         await profileRef.update({ role: 'admin' });
         console.log(`Elevated ${user.email} to Admin role.`);
      }
    } catch (e) {
      console.error(`Failed to migrate user ${user.email}:`, e.message);
    }
  }
}

async function migrateStorage() {
  console.log('--- Migrating Storage (Cloud Vault) ---');
  // Listing files in Supabase storage is a bit different
  const { data: files, error } = await supabase.storage.from('cloud_vault').list('', { limit: 100 });
  
  if (error) {
    console.error('Error listing Supabase storage files:', error);
    return;
  }

  console.log(`Found ${files.length} items in root of cloud_vault.`);
  
  // Note: List is shallow by default. We might need recursive listing if there are folders.
  // In our case, files are stored as userId/filename
  // Let's assume we need to iterate through user folders
  const { data: userFolders, error: folderError } = await supabase.storage.from('cloud_vault').list();
  if (folderError) {
     console.error('Error listing folders:', folderError);
     return;
  }

  for (const folder of userFolders) {
     if (folder.id === null) { // It's a folder
        const { data: userFiles, error: fileError } = await supabase.storage.from('cloud_vault').list(folder.name);
        if (fileError) continue;
        
        for (const file of userFiles) {
           const fullPath = `${folder.name}/${file.name}`;
           console.log(`Migrating file: ${fullPath}`);
           
           try {
              const { data, error: downloadError } = await supabase.storage.from('cloud_vault').download(fullPath);
              if (downloadError) throw downloadError;
              
              const buffer = Buffer.from(await data.arrayBuffer());
              const firebaseFile = storage.file(fullPath);
              await firebaseFile.save(buffer, {
                 contentType: file.metadata?.mimetype || 'application/pdf'
              });
              console.log(`Uploaded to Firebase Storage: ${fullPath}`);
           } catch (e) {
              console.error(`Failed to migrate file ${fullPath}:`, e.message);
           }
        }
     }
  }
}
async function migrateNotifications() {
  console.log('--- Migrating Notifications ---');
  const { data: notifs, error } = await supabase.from('notifications').select('*');
  
  if (error) {
    console.error('Error fetching notifications from Supabase:', error);
    return;
  }

  console.log(`Found ${notifs.length} records.`);
  
  for (const notif of notifs) {
    try {
      await db.collection('notifications').doc(notif.id).set({
        title: notif.title || 'System Update',
        message: notif.message || 'No details provided.',
        type: notif.type || 'system',
        createdAt: notif.created_at ? admin.firestore.Timestamp.fromDate(new Date(notif.created_at)) : admin.firestore.FieldValue.serverTimestamp()
      });
      console.log(`Migrated Notification: ${notif.title || 'System Update'}`);
    } catch (e) {
      console.error(`Failed to migrate notification ${notif.id}:`, e.message);
    }
  }
}

async function run() {
  try {
    await migrateCurrentAffairs();
    await migrateUsers();
    await migrateStorage();
    await migrateNotifications();

    console.log('--- Migration A to Z Completed ---');
  } catch (e) {
    console.error('Migration failed:', e);
  } finally {
    process.exit(0);
  }
}


run();
