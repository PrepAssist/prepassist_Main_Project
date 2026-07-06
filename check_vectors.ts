import * as admin from 'firebase-admin';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
        }),
    });
}
const db = admin.firestore();

async function run() {
    const snap = await db.collection('cloud_notes').where('isStaged', '==', true).get();
    snap.docs.forEach(doc => {
        const d = doc.data();
        console.log(`Raw Note: ${d.title} | Subject: ${d.subject} | Has Embedding: ${!!d.embedding}`);
    });
}
run();
