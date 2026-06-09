import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const snap = await adminDb.collection("cloud_notes").where("userId", "==", "cae718e8-5fc5-454a-870e-ca884b878f16").limit(20).get();
    console.log("Recent notes for user:");
    snap.forEach(doc => {
        const data = doc.data();
        console.log(`- ID: ${doc.id}, Title: ${data.title}, Staged: ${data.isStaged}, Date: ${data.createdAt ? new Date(data.createdAt).toISOString() : 'none'}`);
    });
}
run().catch(console.error);
