const admin = require('firebase-admin');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function inspect() {
    const docRef = db.collection('cloud_notes').doc('local_mpzepuqk');
    const docSnap = await docRef.get();
    if (docSnap.exists) {
        const data = docSnap.data();
        console.log("=== NOTE local_mpzepuqk ===");
        console.log("title:", data.title);
        console.log("createdAt:", data.createdAt);
        console.log("lastSyncDate:", data.lastSyncDate);
        console.log("lastRAGSyncDate:", data.lastRAGSyncDate);
        console.log("hasUpdates:", data.hasUpdates);
        console.log("updatesList length:", (data.updatesList || []).length);
        console.log("disableUpdates:", data.disableUpdates);
        console.log("isStaged:", data.isStaged);
    } else {
        console.log("Note local_mpzepuqk not found!");
    }

    const logRef = db.collection('rag_logs').doc('1780572211591');
    const logSnap = await logRef.get();
    if (logSnap.exists) {
        console.log("\n=== RAG LOG 1780572211591 ===");
        console.log(logSnap.data());
    } else {
        console.log("Log 1780572211591 not found!");
    }
}

inspect().catch(console.error);
