const admin = require('firebase-admin');
const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

async function inspect() {
  const snap = await db.collection('upsc_keywords').get();
  console.log('Total documents in upsc_keywords:', snap.size);

  const groupTagStats = {};
  const topicStats = {};

  snap.forEach(doc => {
    const data = doc.data();
    const groupTag = data.groupTag || '#General';
    const topic = data.topic || data.keyword || 'General';
    const weight = (data.totalPrelimsCount || 0) + (data.totalMainsCount || 0) + (data.totalQuizSeriesCount || 0) || data.totalOccurrences || 1;

    if (!groupTagStats[groupTag]) {
      groupTagStats[groupTag] = { totalWeight: 0, count: 0, topics: new Set() };
    }
    groupTagStats[groupTag].totalWeight += weight;
    groupTagStats[groupTag].count += 1;
    groupTagStats[groupTag].topics.add(topic);

    const fullTopicKey = `${groupTag} -> ${topic}`;
    if (!topicStats[fullTopicKey]) {
      topicStats[fullTopicKey] = { groupTag, topic, totalWeight: 0, count: 0, keywords: [] };
    }
    topicStats[fullTopicKey].totalWeight += weight;
    topicStats[fullTopicKey].count += 1;
    topicStats[fullTopicKey].keywords.push({ id: doc.id, kw: data.keyword, weight });
  });

  console.log('\n--- Group Tags with Weight > 400 ---');
  Object.entries(groupTagStats)
    .filter(([_, s]) => s.totalWeight > 400)
    .forEach(([tag, s]) => {
      console.log(`Tag: ${tag} | Weight: ${s.totalWeight} | Keywords: ${s.count} | Unique Topics: ${s.topics.size}`);
    });

  console.log('\n--- Subtopics with Weight >= 56 ---');
  const heavyTopics = Object.values(topicStats).filter(s => s.totalWeight >= 56);
  console.log(`Found ${heavyTopics.length} subtopics with weight >= 56:`);
  heavyTopics.sort((a, b) => b.totalWeight - a.totalWeight).slice(0, 30).forEach(s => {
    console.log(`[${s.groupTag}] "${s.topic}": Total Weight = ${s.totalWeight}, # of raw keywords = ${s.count}`);
    if (s.keywords.length <= 10) {
      console.log(`   Keywords:`, s.keywords.map(k => `${k.kw} (${k.weight})`).join(', '));
    } else {
      console.log(`   First 5 Keywords:`, s.keywords.slice(0, 5).map(k => `${k.kw} (${k.weight})`).join(', '), `... (+${s.keywords.length - 5} more)`);
    }
  });

  console.log('\n--- Specifically inspecting Air Pollution ---');
  Object.values(topicStats).filter(s => s.groupTag.toLowerCase().includes('pollution') || s.topic.toLowerCase().includes('pollution')).forEach(s => {
    console.log(`[${s.groupTag}] "${s.topic}": Total Weight = ${s.totalWeight}, # of raw keywords = ${s.count}`);
    console.log(`   All Keywords (${s.keywords.length}):`, s.keywords.map(k => `${k.kw} (${k.weight})`).join(' | '));
  });
}

inspect().catch(console.error);
