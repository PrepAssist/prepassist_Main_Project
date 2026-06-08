const admin = require('firebase-admin');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function migrate() {
    console.log("Starting RAG Sync Timestamp Migration...");
    const snap = await db.collection('cloud_notes').get();
    const batch = db.batch();
    let count = 0;
    
    snap.docs.forEach(doc => {
       const data = doc.data();
       if (!data.isStaged && data.lastSyncDate && !data.lastRAGSyncDate) {
          batch.update(doc.ref, { lastRAGSyncDate: data.lastSyncDate });
          count++;
          console.log(`Setting lastRAGSyncDate for note: "${data.title}" to ${data.lastSyncDate}`);
       }
    });

    if (count > 0) {
       await batch.commit();
       console.log(`Successfully migrated ${count} notes!`);
    } else {
       console.log("No notes needed migration.");
    }
}

migrate().catch(console.error);
