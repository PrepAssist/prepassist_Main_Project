const admin = require('firebase-admin');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');

dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

// Initialize Firebase Admin
const serviceAccountPath = path.resolve(__dirname, '../gcp-key.json');
let credential;
if (fs.existsSync(serviceAccountPath)) {
    credential = admin.credential.cert(JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8')));
}

if (credential) {
    admin.initializeApp({
        credential,
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
    });
} else {
    console.error("No credentials found for Firebase Admin");
    process.exit(1);
}

const db = admin.firestore();

async function fixStuckLogs() {
    console.log("Checking for stuck 'running' logs in rag_logs...");
    const snap = await db.collection("rag_logs")
        .where("status", "==", "running")
        .get();

    console.log(`Found ${snap.size} stuck logs.`);

    if (snap.size === 0) {
        console.log("No stuck logs found.");
        return;
    }

    const batch = db.batch();
    snap.forEach(docSnap => {
        const data = docSnap.data();
        console.log(`Fixing log: ID=${docSnap.id}, StartTime=${new Date(data.startTime).toLocaleString()}, Progress=${data.syncedCount}/${data.processedCount || data.processed}`);
        
        // If it completed the items (e.g. 55/55), mark as success, otherwise mark as error/failed
        const isCompleted = data.syncedCount && data.processedCount && (data.syncedCount >= data.processedCount);
        const finalStatus = isCompleted ? 'success' : 'error';
        
        batch.update(docSnap.ref, {
            status: finalStatus,
            error: isCompleted ? null : 'Execution was interrupted or timed out'
        });
    });

    await batch.commit();
    console.log("Successfully updated stuck logs status in Firestore!");
}

fixStuckLogs();
