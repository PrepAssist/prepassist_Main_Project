const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function audit() {
  const snap = await db.collection('upsc_keywords').get();
  console.log('Total documents in upsc_keywords:', snap.size);

  const groupTagStats = {};
  const topicStats = {};
  let oversizedCount = 0;
  let maxWeight = 0;
  let maxDoc = null;

  snap.forEach(doc => {
    const data = doc.data();
    const groupTag = data.groupTag || '#General';
    const topic = data.topic || data.keyword || 'General';
    const weight = (data.totalPrelimsCount || 0) + (data.totalMainsCount || 0) + (data.totalQuizSeriesCount || 0) || data.totalOccurrences || 1;

    if (weight >= 56) {
      oversizedCount++;
    }
    if (weight > maxWeight) {
      maxWeight = weight;
      maxDoc = { id: doc.id, keyword: data.keyword, weight, groupTag, topic };
    }

    if (!groupTagStats[groupTag]) {
      groupTagStats[groupTag] = { totalWeight: 0, count: 0, topics: [] };
    }
    groupTagStats[groupTag].totalWeight += weight;
    groupTagStats[groupTag].count += 1;
    groupTagStats[groupTag].topics.push({ id: doc.id, kw: data.keyword, weight });
  });

  console.log(`\n=== AUDIT RESULTS ===`);
  console.log(`Total documents: ${snap.size}`);
  console.log(`Documents with weight >= 56: ${oversizedCount}`);
  console.log(`Max document weight: ${maxWeight}`, maxDoc);

  console.log(`\n--- Inspecting #AirPollutionAndEnvironmentalGovernance ---`);
  const airGroup = Object.entries(groupTagStats).find(([tag]) => tag.toLowerCase().includes('pollution'));
  if (airGroup) {
    console.log(`Group: ${airGroup[0]} | Total Weight: ${airGroup[1].totalWeight} | # Subtopics: ${airGroup[1].count}`);
    airGroup[1].topics.forEach(t => console.log(`   - ${t.kw}: ${t.weight}`));
  }

  console.log(`\n--- Inspecting Accordion Groups Total Weights ---`);
  let maxGroupWeight = 0;
  let maxGroupTag = null;
  Object.entries(groupTagStats).forEach(([tag, stats]) => {
    if (stats.totalWeight > maxGroupWeight) {
      maxGroupWeight = stats.totalWeight;
      maxGroupTag = tag;
    }
  });
  console.log(`Max Accordion Group Weight: ${maxGroupWeight} in "${maxGroupTag}"`);
  console.log(`Total Accordion Groups: ${Object.keys(groupTagStats).length}`);
}

audit().catch(console.error);
