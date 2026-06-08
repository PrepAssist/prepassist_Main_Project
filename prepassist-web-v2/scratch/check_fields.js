const admin = require('firebase-admin');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function checkFields() {
    const snap = await db.collection('cloud_notes').get();
    const allKeys = new Set();
    snap.docs.forEach(doc => {
       Object.keys(doc.data()).forEach(k => allKeys.add(k));
    });
    console.log("All unique keys in cloud_notes:", Array.from(allKeys));
}

checkFields().catch(console.error);
