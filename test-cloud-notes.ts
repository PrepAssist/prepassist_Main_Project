import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const snap = await adminDb.collection("cloud_notes").orderBy("createdAt", "desc").limit(5).get();
    console.log("Latest 5 cloud notes:");
    snap.forEach(doc => {
        const data = doc.data();
        console.log(`- ID: ${doc.id}, Title: ${data.title}, UserID: ${data.userId}, Staged: ${data.isStaged}, Date: ${data.createdAt ? new Date(data.createdAt).toISOString() : 'none'}`);
    });
}
run().catch(console.error);
