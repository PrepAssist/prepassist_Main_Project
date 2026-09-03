const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function analyze() {
  const kwsSnap = await db.collection('upsc_keywords').get();
  
  // Find all keywords with weight > 56
  const bigKws = [];
  kwsSnap.forEach(d => {
    const data = d.data();
    const total = (data.totalPrelimsCount || 0) + (data.totalMainsCount || 0) + (data.totalQuizSeriesCount || 0) || data.totalOccurrences || 1;
    if (total >= 56) {
      bigKws.push({
        id: d.id,
        keyword: data.keyword,
        topic: data.topic,
        groupTag: data.groupTag,
        total,
        prelims: data.totalPrelimsCount || 0,
        mains: data.totalMainsCount || 0,
        paper: data.paper,
        category: data.category
      });
    }
  });

  console.log(`Total keywords with total count >= 56: ${bigKws.length}`);
  bigKws.sort((a, b) => b.total - a.total);
  bigKws.slice(0, 25).forEach(k => {
    console.log(`- "${k.keyword}" (id: ${k.id}): ${k.total} (Prelims: ${k.prelims}, Mains: ${k.mains}) [${k.groupTag} -> ${k.topic}]`);
  });

  // Also check questions with "Air Pollution, AQI & CAQM (GRAP Framework)" in question_bank and mains_questions
  const qbAir = await db.collection('question_bank').where('keywords', 'array-contains', 'Air Pollution, AQI & CAQM (GRAP Framework)').limit(5).get();
  console.log(`\nSample question_bank with Air Pollution keyword (${qbAir.size} found):`);
  qbAir.forEach(d => {
    const data = d.data();
    console.log(`ID: ${d.id} | Subtopic: ${data.subtopic || data.topic} | Question: ${data.question?.substring(0, 70)}`);
  });

  const mainsAir = await db.collection('mains_questions').where('keywords', 'array-contains', 'Air Pollution, AQI & CAQM (GRAP Framework)').limit(5).get();
  console.log(`\nSample mains_questions with Air Pollution keyword (${mainsAir.size} found):`);
  mainsAir.forEach(d => {
    const data = d.data();
    console.log(`ID: ${d.id} | Topic: ${data.topic} | Question: ${data.questionText?.substring(0, 70)}`);
  });
}

analyze().catch(console.error);
