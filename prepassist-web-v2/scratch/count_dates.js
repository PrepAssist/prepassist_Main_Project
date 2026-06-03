const admin = require('firebase-admin');
require('dotenv').config({ path: '../.env.local' });

const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function checkDates() {
  const snapshot = await db.collection('current_affairs')
    .get();
    
  let count2026_04_10 = 0;
  let countOther = 0;
  snapshot.docs.forEach(doc => {
    if (doc.data().publishDate === '2026-04-10') count2026_04_10++;
    else countOther++;
  });
  console.log(`2026-04-10: ${count2026_04_10}`);
  console.log(`Other: ${countOther}`);
}

checkDates().catch(console.error);
