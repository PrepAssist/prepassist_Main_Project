const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function countAll() {
  const [qbSnap, mainsSnap, upscKwsSnap, attendanceSnap] = await Promise.all([
    db.collection('question_bank').select().get(),
    db.collection('mains_questions').select().get(),
    db.collection('upsc_keywords').select().get(),
    db.collection('user_keyword_attendance').select().get(),
  ]);

  console.log('Total question_bank docs:', qbSnap.size);
  console.log('Total mains_questions docs:', mainsSnap.size);
  console.log('Total upsc_keywords docs:', upscKwsSnap.size);
  console.log('Total user_keyword_attendance docs:', attendanceSnap.size);
}

countAll().catch(console.error);
