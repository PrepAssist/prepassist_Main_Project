const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();
async function run() {
  const snapshot = await db.collection('upsc_keywords').select('category').get();
  console.log("Total Keywords in DB:", snapshot.docs.length);
}
run().catch(console.error);
