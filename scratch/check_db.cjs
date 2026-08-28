const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();
async function run() {
  const snap = await db.collection('upsc_keywords').limit(10).get();
  snap.forEach(doc => {
    const data = doc.data();
    console.log(doc.id, "=> Keyword:", data.keyword, " | Tags:", data.tags, " | Dimensions:", data.dimensions);
  });
}
run().catch(console.error);
