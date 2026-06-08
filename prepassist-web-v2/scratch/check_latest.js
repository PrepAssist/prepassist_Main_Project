const admin = require('firebase-admin');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function checkLatest() {
    const snap = await db.collection('cloud_notes').orderBy('createdAt', 'desc').limit(2).get();
    snap.docs.forEach(doc => {
       console.log("Document ID:", doc.id);
       console.log(JSON.stringify(doc.data(), null, 2));
       console.log("-----------------------------------------");
    });
}

checkLatest().catch(console.error);
