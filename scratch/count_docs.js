require('dotenv').config({ path: '.env.local' });
const admin = require('firebase-admin');
const path = require('path');

const privateKey = process.env.GCP_PRIVATE_KEY;
const clientEmail = process.env.GCP_CLIENT_EMAIL;
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

if (privateKey && clientEmail && projectId) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    }),
  });
} else {
  admin.initializeApp({
    credential: admin.credential.cert(path.resolve(process.cwd(), 'gcp-key.json')),
  });
}

const db = admin.firestore();

async function run() {
  const notes = await db.collection('cloud_notes').get();
  const affairs = await db.collection('current_affairs').get();
  console.log(`Cloud Notes: ${notes.size}`);
  console.log(`Current Affairs: ${affairs.size}`);
  process.exit(0);
}

run().catch(console.error);
