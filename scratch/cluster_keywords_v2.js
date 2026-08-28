const { GoogleGenerativeAI } = require("@google/generative-ai");
const admin = require("firebase-admin");
const serviceAccount = require("../gcp-key.json");

require("dotenv").config({ path: ".env.local" });

const genAI = new GoogleGenerativeAI(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash", generationConfig: { responseMimeType: "application/json" } });

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});
const db = admin.firestore();

async function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function run() {
  const snap = await db.collection("upsc_keywords").get();
  
  const groups = {};
  snap.docs.forEach(d => {
    const data = d.data();
    const tag = data.groupTag || "#General";
    if (!groups[tag]) groups[tag] = [];
    
    let weight = (data.totalOccurrences || 0) + (data.totalPrelimsCount || 0) + (data.totalMainsCount || 0) + (data.totalQuizSeriesCount || 0);
    
    groups[tag].push({
      id: d.id,
      keyword: data.keyword,
      weight: weight,
      oldTopic: data.topic || ""
    });
  });

  const updates = [];

  for (const [tag, items] of Object.entries(groups)) {
    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    
    // Check if we already processed this in a previous run
    // Wait, this is a fresh run, but let's just do it.
    
    console.log(`\nProcessing ${tag} (${items.length} items, weight: ${totalWeight})...`);
    
    const targetGroupsCount = Math.max(1, Math.ceil(totalWeight / 400));
    
    const prompt = `
You are a UPSC syllabus categorizer.
Category: ${tag}. Total weight: ${totalWeight}.

1. Assign a NEW #groupTag to each item so that each #groupTag has roughly <= 400 total weight. Aim for ${targetGroupsCount} distinct #groupTags. (Format: #CamelCase)
2. Assign each item a "subTopic" (string). Items with similar meaning MUST share the EXACT SAME subTopic string.

Return ONLY a JSON array:
[ { "id": "item-id", "groupTag": "#Tag", "subTopic": "Topic" } ]

Input Items:
${JSON.stringify(items.map(i => ({id: i.id, kw: i.keyword, wt: i.weight})), null, 2)}
`;

    let retries = 3;
    let success = false;
    while(retries > 0 && !success) {
      try {
        const result = await Promise.race([
          model.generateContent(prompt),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 30000))
        ]);
        const response = await result.response;
        let text = response.text();
        if (text.startsWith("```json")) text = text.substring(7, text.length - 3);
        const parsed = JSON.parse(text);
        console.log(`✅ Successfully clustered ${tag} into ${parsed.length} items.`);
        parsed.forEach(p => updates.push(p));
        success = true;
      } catch (e) {
        console.error(`❌ Error clustering ${tag} (retries left: ${retries - 1}):`, e.message);
        retries--;
        await delay(2000);
      }
    }
    
    await delay(1000);
  }

  console.log(`\nWriting ${updates.length} updates to Firestore...`);
  const batch = db.batch();
  let count = 0;
  for (const update of updates) {
    if (!update.id || !update.groupTag || !update.subTopic) continue;
    const ref = db.collection("upsc_keywords").doc(update.id);
    batch.update(ref, { 
      groupTag: update.groupTag,
      topic: update.subTopic
    });
    count++;
    if (count % 400 === 0) { await batch.commit(); console.log(`Committed ${count}...`); }
  }
  if (count % 400 !== 0) { await batch.commit(); console.log(`Committed remaining. Total: ${count}`); }
  console.log("Done!");
}

run();
