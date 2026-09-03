const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function checkQuestions() {
  const docSnap = await db.collection('upsc_keywords').doc('air-pollution-aqi-caqm-grap-framework').get();
  console.log('Doc air-pollution-aqi-caqm-grap-framework:', docSnap.data());

  // Let's check how many questions have this keyword or what questions exist
  const qSnap = await db.collection('questions').where('keywordId', '==', 'air-pollution-aqi-caqm-grap-framework').limit(5).get();
  console.log('Questions with keywordId air-pollution-aqi-caqm-grap-framework:', qSnap.size);
  qSnap.forEach(d => {
    console.log('Q:', d.id, d.data().title || d.data().question?.substring(0, 80));
  });

  // Let's check all collections in Firestore to see where questions are stored
  const collections = await db.listCollections();
  console.log('Collections in Firestore:', collections.map(c => c.id));
}

checkQuestions().catch(console.error);
