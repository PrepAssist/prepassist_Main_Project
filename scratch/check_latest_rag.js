const admin = require('firebase-admin');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function checkLatestRag() {
    const snap = await db.collection('rag_logs').orderBy('startTime', 'desc').limit(3).get();
    snap.docs.forEach(doc => {
       console.log(doc.id, doc.data());
    });
}

checkLatestRag().catch(console.error);
