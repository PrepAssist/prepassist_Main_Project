import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const doc1 = await adminDb.collection("cloud_notes").doc("local_mq6a60ya").get();
    const doc2 = await adminDb.collection("cloud_notes").doc("local_mq6a6xa2").get();
    console.log(`Vault Content (first 100): ${doc1.data()?.content.substring(0, 100)}`);
    console.log(`Tracker Content (first 100): ${doc2.data()?.content.substring(0, 100)}`);
}
run().catch(console.error);
