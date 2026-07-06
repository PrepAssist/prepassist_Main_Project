const fs = require('fs');
const env = fs.readFileSync('.env.local', 'utf8');

const m1 = env.match(/FIREBASE_PROJECT_ID=(.*)/)[1].trim();
const m2 = env.match(/FIREBASE_CLIENT_EMAIL=(.*)/)[1].trim();
const m3 = env.match(/FIREBASE_PRIVATE_KEY=\"?(.*?)\"?$/m)[1].replace(/\\\\n/g, '\n');
const pcKey = env.match(/PINECONE_API_KEY=\"?(.*?)\"?$/m)[1].trim();
const goKey = (env.match(/GOOGLE_API_KEY=(.*)/) || env.match(/GOOGLE_GENERATIVE_AI_API_KEY=(.*)/))[1].trim();

const admin = require('firebase-admin');
admin.initializeApp({
  credential: admin.credential.cert({ projectId: m1, clientEmail: m2, privateKey: m3 })
});

const { Pinecone } = require('@pinecone-database/pinecone');
const pc = new Pinecone({ apiKey: pcKey });

async function run() {
  const db = admin.firestore();
  
  // Find the master note
  let coreNote = null;
  const snap = await db.collection('cloud_notes').where('isStaged', '==', false).get();
  snap.forEach(d => {
    if(d.data().title && d.data().title.includes('core')) coreNote = {id: d.id, ...d.data()};
  });
  
  if(!coreNote) { console.log('Core note not found'); return; }
  console.log('Found Core Note:', coreNote.title, coreNote.content ? coreNote.content.substring(0, 50) : 'no content');
  
  // Embed it
  const taskText = `Represent this UPSC academic sentence for retrieval: ${coreNote.content.substring(0, 5000)}`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${goKey}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "models/gemini-embedding-2", content: { parts: [{ text: taskText }] }, outputDimensionality: 3072 })
  });
  
  const data = await response.json();
  const vector = data.embedding?.values;
  if(!vector) { console.log('Vector failed:', data); return; }
  
  console.log('Vector generated length:', vector.length);
  
  // Query Pinecone
  const index = pc.index('cloud-vault');
  const res = await index.query({ vector, topK: 10, includeMetadata: true });
  
  console.log('\n--- Pinecone Matches ---');
  res.matches.forEach(m => {
    console.log(`[Score: ${m.score.toFixed(3)}] ${m.id} | ${m.metadata.title}`);
  });
}

run().catch(console.error);
