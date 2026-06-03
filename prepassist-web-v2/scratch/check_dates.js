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
    .orderBy('createdAt', 'desc')
    .limit(10)
    .get();

  snapshot.docs.forEach(doc => {
    const data = doc.data();
    console.log(`ID: ${doc.id}`);
    console.log(`Title: ${data.title}`);
    console.log(`Source: ${data.source}`);
    console.log(`publishDate: ${data.publishDate} (${typeof data.publishDate})`);
    if (data.createdAt) {
      console.log(`createdAt: ${data.createdAt.toDate()}`);
    } else {
      console.log(`createdAt: undefined`);
    }
    console.log('---');
  });
}
//to check the dates of current affairs
// node scratch/check_dates.js

checkDates().catch(console.error);
