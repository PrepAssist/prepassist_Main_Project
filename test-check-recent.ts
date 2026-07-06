import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const snapshot = await adminDb.collection("cloud_notes").orderBy("createdAt", "desc").limit(5).get();
    snapshot.forEach(doc => {
        const d = doc.data();
        console.log(`ID: ${doc.id}, Title: ${d.title}, Staged: ${d.isStaged}, Date: ${new Date(d.createdAt).toISOString()}, Type: ${d.type}`);
    });
}
run().catch(console.error);
