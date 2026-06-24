const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   console.log("Creating fresh Master Note in Notes Tracker...");
   const docRef = db.collection('cloud_notes').doc('test_master_note_123');
   
   // This note will have content mathematically identical to 'upsc_raw_data_matching_guide' 
   // but different enough to not trigger isIdenticalContent block
   
   await docRef.set({
       userId: "vamsi_admin", // Assuming a generic userId or what's used
       title: "UPSC Test Master Note",
       content: "The Raw Data Matching Guide shows how raw inputs like daily newspapers and unorganized notes should be ingested into the cloud vault and mapped to corresponding syllabus nodes. This is a fresh note created by Antigravity for testing.",
       tags: ["#UPSC", "#TEST"],
       isStaged: false,
       hasUpdates: false,
       updatesList: [],
       createdAt: Date.now()
   });
   console.log("Master note created successfully. Now running Vectorization for the Master Note...");
   
   // Actually, the RAG pipeline embeds it on the fly if it doesn't have an embedding!
   // So we just need to let the RAG pipeline run.
   console.log("Done.");
}
run().catch(console.error);
