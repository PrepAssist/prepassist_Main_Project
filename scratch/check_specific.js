const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function check() {
  const snap = await db.collection('current_affairs').where('publishDate', '==', '2026-05-05').get();
  console.log(`Found ${snap.size} articles for 2026-05-05`);
}
check();
