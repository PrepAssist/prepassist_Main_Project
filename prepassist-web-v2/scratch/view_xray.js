const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function checkMCQ() {
    const snap = await db.collectionGroup('xray_history').orderBy('createdAt', 'desc').limit(2).get();
    if (snap.empty) {
        const jobsSnap = await db.collection('xray_jobs').orderBy('createdAt', 'desc').limit(2).get();
        jobsSnap.docs.forEach(doc => {
            console.log("Job ID:", doc.id);
            const results = doc.data().results;
            if (results && results.sentences) {
                results.sentences.forEach((s, idx) => {
                    console.log(`Sentence ${idx + 1}:`, s.text);
                    console.log("Prelims Practice:", JSON.stringify(s.prelims_practice));
                    console.log("---");
                });
            }
        });
        return;
    }
    snap.docs.forEach(doc => {
       console.log("XRay Hist ID:", doc.id);
       const data = doc.data();
       if (data.payload && data.payload.sentences) {
           data.payload.sentences.forEach((s, idx) => {
               console.log(`Sentence ${idx + 1}:`, s.text);
               console.log("Prelims Practice:", s.prelims_practice);
               console.log("---");
           });
       }
    });
}

checkMCQ().catch(console.error);
