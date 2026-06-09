require('dotenv').config({path: '.env.local'});
const admin = require('firebase-admin');

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
        })
    });
}

const db = admin.firestore();

async function reset() {
    const snap = await db.collection("cloud_notes").get();
    const batch = db.batch();
    let count = 0;

    snap.docs.forEach(doc => {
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
