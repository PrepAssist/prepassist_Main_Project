const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   const d = await db.collection('cloud_notes').doc('test_master_note_123').get();
   const data = d.data();
   console.log("Title:", data.title);
   console.log("Updates List:");
   (data.updatesList || []).forEach((u, i) => {
       console.log(`[${i+1}] ${u.title} (Source: ${u.source})`);
   });
}
run().catch(console.error);
