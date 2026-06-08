const admin = require('firebase-admin');
require('dotenv').config({ path: '../.env.local' });

const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function checkRecentSources() {
  const snapshot = await db.collection('current_affairs')
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();
    
  const sourceCount = {};
  snapshot.docs.forEach(doc => {
    const s = doc.data().source;
    sourceCount[s] = (sourceCount[s] || 0) + 1;
  });
  
  console.log("Sources of the 50 most recent articles:");
  console.log(sourceCount);
}

checkRecentSources().catch(console.error);
