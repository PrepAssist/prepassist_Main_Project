const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

const envContent = fs.readFileSync('.env', 'utf8');
const envVars = {};
envContent.split('\n').forEach(line => {
  const match = line.match(/^([^#=]+)=(.*)$/);
  if (match) envVars[match[1].trim()] = match[2].trim().replace(/^"|"$/g, '');
});

const serviceAccount = require('../gcp-key.json');
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}
const db = admin.firestore();

const API_KEY = envVars.GOOGLE_API_KEY || envVars.GOOGLE_GENERATIVE_AI_API_KEY;

async function askGemini(prompt) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + API_KEY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1
      }
    })
  });
  
  const data = await response.json();
  if (data.error) throw new Error(data.error.message);
  
  let rawText = data.candidates[0].content.parts[0].text;
  return JSON.parse(rawText);
}

async function clusterCategory(categoryName) {
  console.log("Processing category: " + categoryName);
  const snap = await db.collection('upsc_keywords').where('category', '==', categoryName).get();
  
  if (snap.empty) {
    console.log("No keywords found for " + categoryName);
    return;
  }
  
  const docs = [];
  snap.forEach(d => docs.push({ id: d.id, name: d.data().keyword }));
  
  console.log("Found " + docs.length + " keywords. Starting clustering...");
  
  const batchSize = 100;
  for (let i = 0; i < docs.length; i += batchSize) {
    const chunk = docs.slice(i, i + batchSize);
    const keywordNames = chunk.map(c => c.name);
    
    const prompt = "You are an expert UPSC Civil Services syllabus ontology architect.\n" +
"I have a list of UPSC syllabus keywords in the category " + categoryName + ".\n" +
"Your task is to cluster them into highly specific thematic hashtags (e.g. #EuropeanInfluenceInMughalArt, #MughalAdministration, #MedievalIndianCulture, #FundamentalRights, #PanchayatiRaj, etc).\n" +
"Aim for roughly 10-30 keywords per hashtag bucket.\n\n" +
"KEYWORDS:\n" +
JSON.stringify(keywordNames) + "\n\n" +
"OUTPUT INSTRUCTION:\n" +
"Return ONLY a valid JSON object where keys are the exact keyword names provided, and values are the assigned hashtag (starting with '#'). Example:\n" +
"{\n" +
"  \"Mansabdari System\": \"#MughalAdministration\",\n" +
"  \"Ajanta Cave Murals\": \"#MedievalIndianArt\"\n" +
"}\n";

    try {
      console.log("Sending batch " + i + " to " + (i + chunk.length) + " to Gemini...");
      const mapping = await askGemini(prompt);
      
      let batch = db.batch();
      let updatesCount = 0;
      
      for (const doc of chunk) {
        const tag = mapping[doc.name];
        if (tag) {
          const ref = db.collection('upsc_keywords').doc(doc.id);
          batch.update(ref, { groupTag: tag });
          updatesCount++;
        }
      }
      
      await batch.commit();
      console.log("Successfully assigned hashtags to " + updatesCount + " keywords in this batch.");
    } catch (err) {
      console.error("Error clustering batch " + i + ":", err);
    }
  }
}

async function run() {
  if (!API_KEY) {
    console.error("No Gemini API Key found in .env");
    return;
  }
  
  const categories = ['History', 'Polity', 'Economy', 'Geography', 'Environment', 'Science & Tech', 'Art & Culture', 'International Relations', 'General UPSC'];
  
  for (const cat of categories) {
    await clusterCategory(cat);
  }
  
  console.log("Finished all clustering!");
}

run().catch(console.error);
