const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function checkDates() {
  console.log("Fetching all current_affairs...");
  const snapshot = await db.collection('current_affairs').orderBy('createdAt', 'desc').limit(50).get();
  
  if (snapshot.empty) {
    console.log('No matching documents.');
    return;
  }  

  snapshot.forEach(doc => {
    const data = doc.data();
    console.log(`ID: ${doc.id}`);
    console.log(`Title: ${data.title}`);
    console.log(`Publish Date: "${data.publishDate}" (Type: ${typeof data.publishDate})`);
    console.log('---');
  });
}

checkDates();
