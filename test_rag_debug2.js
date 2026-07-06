const admin = require('firebase-admin');
const fs = require('fs');

if (fs.existsSync('./gcp-key.json')) {
   const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
   if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
} else {
   console.log("No gcp-key.json found");
   process.exit(1);
}

const db = admin.firestore();

async function run() {
   console.log("Checking rag logs...");
   const snap = await db.collection('rag_logs').orderBy('startTime', 'desc').limit(1).get();
   if (!snap.empty) {
      console.log('Latest RAG Run:', snap.docs[0].data());
   }
   
   console.log("\nChecking Master notes with updatesList...");
   const notesSnap = await db.collection('cloud_notes').where('isStaged', '==', false).get();
   notesSnap.forEach(d => {
       const data = d.data();
       if (data.title && data.title.toLowerCase().includes('core')) {
           console.log(d.id, "=>", data.title, "| Updates:", data.updatesList ? data.updatesList.length : 0);
       }
   });
}
run().catch(console.error);
