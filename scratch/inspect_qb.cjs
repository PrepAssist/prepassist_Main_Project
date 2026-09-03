const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function inspectQB() {
  const qbSnap = await db.collection('question_bank').limit(5).get();
  console.log('Sample question_bank doc:');
  qbSnap.forEach(d => console.log(d.id, d.data()));

  const mainsSnap = await db.collection('mains_questions').limit(5).get();
  console.log('Sample mains_questions doc:');
  mainsSnap.forEach(d => console.log(d.id, d.data()));
}

inspectQB().catch(console.error);
