import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const doc = await adminDb.collection("cloud_notes").doc("local_mq6a60ya").get();
    const data = doc.data();
    console.log(`Title: ${data.title}`);
    console.log(`UserId: ${data.userId}`);
    console.log(`Subject: ${data.subject}`);
}
run().catch(console.error);
