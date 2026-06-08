const admin = require('firebase-admin');
require('dotenv').config({ path: '../.env.local' });

const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function updateRecentDates() {
  const today = new Date().toISOString().split('T')[0];
  
  const snapshot = await db.collection('current_affairs')
    .orderBy('createdAt', 'desc')
    .limit(200)
    .get();
    
  const batch = db.batch();
  snapshot.docs.forEach(doc => {
    batch.update(doc.ref, { publishDate: today });
  });
  
  await batch.commit();
  console.log(`Updated ${snapshot.size} recent articles to publishDate: ${today}`);
}

updateRecentDates().catch(console.error);
