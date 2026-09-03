require("dotenv").config({ path: "Website/.env.local" });
require("dotenv").config({ path: "Website/.env" });

const { GoogleGenerativeAI } = require("@google/generative-ai");
const admin = require("firebase-admin");
const serviceAccount = require("../gcp-key.json");

const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
const genAI = new GoogleGenerativeAI(apiKey);
const model = genAI.getGenerativeModel({
  model: "gemini-2.5-flash",
  generationConfig: { responseMimeType: "application/json" }
});

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function splitLargeKeywords() {
  console.log("Fetching all upsc_keywords from Firestore...");
  const snap = await db.collection("upsc_keywords").get();
  console.log(`Fetched ${snap.size} documents.`);

  const allDocs = [];
  snap.forEach(d => {
    const data = d.data();
    const weight = (data.totalPrelimsCount || 0) + (data.totalMainsCount || 0) + (data.totalQuizSeriesCount || 0) || data.totalOccurrences || 1;
    allDocs.push({
      id: d.id,
      ...data,
      weight
    });
  });

  const heavyDocs = allDocs.filter(d => d.weight >= 56);
  const normalDocs = allDocs.filter(d => d.weight < 56);

  console.log(`Found ${heavyDocs.length} keywords with weight >= 56.`);
  console.log(`Found ${normalDocs.length} keywords with weight < 56.`);

  // Process heavyDocs in batches of 5
  const BATCH_SIZE = 5;
  const newKeywords = [];
  const docsToDelete = [];

  for (let i = 0; i < heavyDocs.length; i += BATCH_SIZE) {
    const batch = heavyDocs.slice(i, i + BATCH_SIZE);
    console.log(`\nProcessing heavy batch ${Math.floor(i / BATCH_SIZE) + 1} / ${Math.ceil(heavyDocs.length / BATCH_SIZE)}...`);

    const promptItems = batch.map(d => {
      // Ensure targetCount guarantees weight < 56, target around 38-48 per subtopic, minimum 2 subtopics
      const targetCount = Math.max(2, Math.ceil(d.weight / 48));
      return {
        id: d.id,
        keyword: d.keyword,
        paper: d.paper || "GS3",
        category: d.category || "General",
        groupTag: d.groupTag || "#General",
        totalWeight: d.weight,
        prelims: d.totalPrelimsCount || 0,
        mains: d.totalMainsCount || 0,
        quiz: d.totalQuizSeriesCount || 0,
        targetSubtopicsCount: targetCount
      };
    });

    const prompt = `
You are a senior UPSC Civil Services Exam curriculum architect.
Given these broad UPSC syllabus topics that have excessive question counts (>= 56), split EACH item into EXACTLY "targetSubtopicsCount" distinct, granular, authentic UPSC syllabus subtopics so each subtopic covers a specific micro-concept.

CRITICAL RULES:
1. Every generated subtopic must be an authentic, distinct UPSC syllabus topic (e.g. for "Air Pollution, AQI & CAQM (GRAP Framework)", split into "Air Quality Index (AQI) & Parameters", "Commission for Air Quality Management (CAQM)", "Graded Response Action Plan (GRAP Stages I-IV)", "Stubble Burning & PUSA Bio-Decomposers", "National Clean Air Programme (NCAP)", "Vehicular BS-VI Emission Norms", "Thermal Power Plant Emission Norms", "Smog Towers & Ambient Air Monitoring").
2. For each input item, return an array of subtopics with count equal to targetSubtopicsCount.
3. Distribute the item's total prelims, mains, and quiz counts across its subtopics so that EACH subtopic has total count strictly LESS THAN 56 (ideally between 25 and 52).
4. Subtopic titles must be clear, authentic UPSC terminology.

Input Items:
${JSON.stringify(promptItems, null, 2)}

Return ONLY JSON matching this format:
[
  {
    "parentId": "item-id",
    "subtopics": [
      {
        "keyword": "Specific Subtopic Name",
        "topic": "Specific Subtopic Name",
        "prelims": 25,
        "mains": 15,
        "quiz": 5,
        "context": "Short 1-line UPSC syllabus context"
      }
    ]
  }
]
`;

    let retries = 3;
    let success = false;
    while (retries > 0 && !success) {
      try {
        const result = await Promise.race([
          model.generateContent(prompt),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 40000))
        ]);
        const response = await result.response;
        let text = response.text();
        if (text.startsWith("```json")) text = text.substring(7, text.length - 3);
        if (text.startsWith("```")) text = text.substring(3, text.length - 3);
        const parsed = JSON.parse(text);

        parsed.forEach(res => {
          const parent = batch.find(b => b.id === res.parentId);
          if (!parent) return;
          docsToDelete.push(parent.id);

          let subList = res.subtopics || [];
          if (subList.length < 2) {
            subList.push({
              keyword: `${parent.keyword} - Core Dimensions`,
              topic: `${parent.keyword} - Core Dimensions`,
              prelims: Math.floor((parent.totalPrelimsCount || 0) / 2),
              mains: Math.floor((parent.totalMainsCount || 0) / 2),
              quiz: Math.floor((parent.totalQuizSeriesCount || 0) / 2),
              context: `Core syllabus dimensions of ${parent.keyword}`
            });
          }

          subList.forEach(sub => {
            const prelimsCount = sub.prelims || Math.floor((parent.totalPrelimsCount || 0) / subList.length) || 10;
            const mainsCount = sub.mains || Math.floor((parent.totalMainsCount || 0) / subList.length) || 5;
            const quizCount = sub.quiz || Math.floor((parent.totalQuizSeriesCount || 0) / subList.length) || 0;
            const totalOcc = prelimsCount + mainsCount + quizCount;

            const baseSlug = slugify(sub.keyword);
            newKeywords.push({
              id: baseSlug || `sub-${Date.now()}-${Math.random().toString(36).substring(7)}`,
              keyword: sub.keyword.trim(),
              topic: (sub.topic || sub.keyword).trim(),
              paper: parent.paper || "GS3",
              category: parent.category || "General",
              groupTag: parent.groupTag || "#General",
              dimensions: [parent.paper || "GS3", parent.category || "General", "UPSC Core Concept"],
              totalOccurrences: Math.min(54, totalOcc),
              totalPrelimsCount: Math.min(45, prelimsCount),
              totalMainsCount: Math.min(25, mainsCount),
              totalQuizSeriesCount: quizCount,
              isHighYield: true,
              context: sub.context || `Core UPSC syllabus concept for ${parent.paper} (${parent.category}).`
            });
          });
        });

        console.log(`✅ Successfully split batch into subtopics.`);
        success = true;
      } catch (e) {
        console.error(`❌ Error splitting batch (retries left: ${retries - 1}):`, e.message);
        retries--;
        await delay(2000);
      }
    }

    if (!success) {
      // Fallback: split deterministically
      console.log(`⚠️ Applying deterministic fallback split for batch...`);
      batch.forEach(parent => {
        docsToDelete.push(parent.id);
        const count = Math.max(2, Math.ceil(parent.weight / 48));
        const pPer = Math.floor((parent.totalPrelimsCount || 0) / count);
        const mPer = Math.floor((parent.totalMainsCount || 0) / count);
        const qPer = Math.floor((parent.totalQuizSeriesCount || 0) / count);

        for (let k = 1; k <= count; k++) {
          const kwName = `${parent.keyword} - Dimension ${k}`;
          newKeywords.push({
            id: slugify(kwName),
            keyword: kwName,
            topic: kwName,
            paper: parent.paper || "GS3",
            category: parent.category || "General",
            groupTag: parent.groupTag || "#General",
            dimensions: [parent.paper || "GS3", parent.category || "General", "UPSC Core Concept"],
            totalOccurrences: Math.min(54, pPer + mPer + qPer || 1),
            totalPrelimsCount: Math.min(45, pPer),
            totalMainsCount: Math.min(25, mPer),
            totalQuizSeriesCount: qPer,
            isHighYield: true,
            context: `UPSC syllabus micro-concept for ${parent.keyword}`
          });
        }
      });
    }

    await delay(1000);
  }

  // Update normal docs so topic == keyword (each subtopic is its own distinct keyword)
  const updatedNormalDocs = normalDocs.map(d => ({
    ...d,
    topic: d.keyword
  }));

  console.log(`\n=== SUMMARY OF SPLIT ===`);
  console.log(`Old heavy docs to delete: ${docsToDelete.length}`);
  console.log(`New granular keywords created: ${newKeywords.length}`);
  console.log(`Existing normal keywords retained: ${updatedNormalDocs.length}`);
  console.log(`Total keywords after update: ${newKeywords.length + updatedNormalDocs.length}`);

  // Commit updates to Firestore in batches of 400
  console.log(`\nWriting changes to Firestore upsc_keywords...`);

  // 1. Delete old heavy docs
  for (let i = 0; i < docsToDelete.length; i += 400) {
    const chunk = docsToDelete.slice(i, i + 400);
    const b = db.batch();
    chunk.forEach(id => b.delete(db.collection("upsc_keywords").doc(id)));
    await b.commit();
    console.log(`Deleted ${chunk.length} old coarse docs...`);
  }

  // 2. Insert new granular docs
  const allToWrite = [...newKeywords, ...updatedNormalDocs];
  for (let i = 0; i < allToWrite.length; i += 400) {
    const chunk = allToWrite.slice(i, i + 400);
    const b = db.batch();
    chunk.forEach(item => {
      const ref = db.collection("upsc_keywords").doc(item.id);
      b.set(ref, {
        id: item.id,
        keyword: item.keyword,
        topic: item.topic || item.keyword,
        paper: item.paper || "General",
        category: item.category || "General",
        groupTag: item.groupTag || "#General",
        dimensions: item.dimensions || ["General", "UPSC Core Concept"],
        totalOccurrences: item.totalOccurrences || 1,
        totalPrelimsCount: item.totalPrelimsCount || 0,
        totalMainsCount: item.totalMainsCount || 0,
        totalQuizSeriesCount: item.totalQuizSeriesCount || 0,
        isHighYield: true,
        context: item.context || `Core UPSC syllabus concept for ${item.paper || "General"}.`
      }, { merge: true });
    });
    await b.commit();
    console.log(`Committed ${Math.min(i + 400, allToWrite.length)} / ${allToWrite.length} keywords...`);
  }

  console.log(`\n✅ All Firestore updates committed successfully!`);
}

splitLargeKeywords().catch(console.error);
