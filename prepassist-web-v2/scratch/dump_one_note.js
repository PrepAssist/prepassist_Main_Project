const admin = require('firebase-admin');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function dump() {
    const snap = await db.collection('cloud_notes').limit(10).get();
    snap.docs.forEach(doc => {
       const data = doc.data();
       console.log(`ID: ${doc.id}`);
       console.log(`title: ${data.title}`);
       console.log(`createdAt type: ${typeof data.createdAt}, value:`, data.createdAt);
       console.log(`lastSyncDate type: ${typeof data.lastSyncDate}, value:`, data.lastSyncDate);
       console.log("------------------");
    });
}

dump().catch(console.error);
