const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   const notesSnap = await db.collection("cloud_notes").get();
   const rawDocs = notesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
   
   console.log("Raw docs count:", rawDocs.length);
   
   const d = await db.collection('cloud_notes').doc('local_mqrrerfg').get();
   const note = d.data();
   note.id = d.id;
   
   // Mock res from Pinecone
   const res = { id: 'local_mqrrdlmx', score: 0.888, isGlobal: false };
   
   const matchDoc = rawDocs.find(d => d.id === res.id);
   if (!matchDoc) {
      console.log(`[RAG DEBUG] Skipping ${res.id} - not found in rawDocs`);
      return;
   }
   if (matchDoc.isStaged !== true) {
      console.log(`[RAG DEBUG] Skipping ${res.id} - isStaged is not true`);
      return;
   }
   
   let ignoredSet = new Set(note.ignoredUpdateIds || []);
   if (note.updatesList && Array.isArray(note.updatesList)) {
      note.updatesList.forEach(u => { if (u.id) ignoredSet.add(u.id); });
   }
   
   console.log("Ignored set:", ignoredSet);
   if (ignoredSet.has(res.id)) {
       console.log("ALREADY IGNORED OR IN UPDATES LIST");
   }
   
   const matchedVault = [{
       title: matchDoc?.title,
       source: "Personal Data Vault",
       id: res.id
   }];
   
   const combinedRaw = [...matchedVault];
   const validRaw = combinedRaw.filter(item => !ignoredSet.has(item.id));
   
   console.log("Valid raw length:", validRaw.length);
}
run().catch(console.error);
