require('dotenv').config({path: '.env.local'});
import { adminDb } from './src/lib/firebase-admin';

async function reset() {
    console.log("Fetching notes...");
    const snap = await adminDb.collection("cloud_notes").get();
    const batch = adminDb.batch();
    let count = 0;

    snap.docs.forEach((doc: any) => {
        const data = doc.data();
        if (!data.isStaged && !data.hasUpdates) {
            batch.update(doc.ref, { lastRAGSyncDate: 0 });
            count++;
        }
    });

    if (count > 0) {
        await batch.commit();
        console.log(`Successfully reset lastRAGSyncDate for ${count} eligible notes.`);
    } else {
        console.log("No notes needed resetting.");
    }
}

reset().catch(console.error);
