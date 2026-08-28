import * as admin from 'firebase-admin';
const serviceAccount = require('../serviceAccountKey.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();
async function run() {
  const snap = await db.collection('upsc_keywords').limit(5).get();
  snap.forEach(doc => console.log(JSON.stringify(doc.data(), null, 2)));
}
run().catch(console.error);
