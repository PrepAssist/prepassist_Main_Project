const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   const notesSnap = await db.collection("cloud_notes").get();
   const rawDocs = notesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
   
   const d = await db.collection('cloud_notes').doc('local_mqrrerfg').get();
   const note = d.data();
   note.id = d.id;
   
   // Mock res from Pinecone
   const res = { id: 'local_mqrrdlmx', score: 0.888, isGlobal: false };
   const matchDoc = rawDocs.find(d => d.id === res.id);
   
   let ignoredSet = new Set(note.ignoredUpdateIds || []);
   if (note.updatesList && Array.isArray(note.updatesList)) {
      note.updatesList.forEach(u => { if (u.id) ignoredSet.add(u.id); });
   }
   
   const matchedVault = [{
       title: matchDoc?.title,
       source: "Personal Data Vault",
       id: res.id
   }];
   
   const combinedRaw = [...matchedVault];
   const validRaw = combinedRaw.filter(item => !ignoredSet.has(item.id));
   
   console.log("validRaw length:", validRaw.length);
   
   // Mock verifyAndSnippetMatches
   const potentialMatches = validRaw;
   const finalVerified = []; // AI returned []
   
   if (finalVerified.length === 0 && potentialMatches.length > 0) {
      console.log("Returning fallback!");
      console.log("finalCombined:", potentialMatches.slice(0, 3));
   } else {
      console.log("Returning finalVerified");
   }
}
run().catch(console.error);
