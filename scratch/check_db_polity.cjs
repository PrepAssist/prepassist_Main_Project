const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();
async function run() {
  const snap = await db.collection('upsc_keywords').where('category', '==', 'History').limit(20).get();
  snap.forEach(doc => {
    const data = doc.data();
    console.log(doc.id, "=> Keyword:", data.keyword);
  });
}
run().catch(console.error);
