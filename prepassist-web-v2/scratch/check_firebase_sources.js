const admin = require('firebase-admin');
require('dotenv').config({ path: '../.env.local' });

const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function checkFirebaseSources() {
  const snapshot = await db.collection('current_affairs').limit(500).get();
  const sources = new Set(snapshot.docs.map(doc => doc.data().source));
  
  console.log("Unique sources in Firebase (sample):");
  sources.forEach(s => console.log(`"${s}"`));
}

checkFirebaseSources().catch(console.error);
