import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const doc = await adminDb.collection("cloud_notes").doc("local_mq6a6xa2").get();
    const data = doc.data();
    console.log(`Title: ${data.title}`);
    console.log(`Updates List:`, JSON.stringify(data.updatesList, null, 2));
}
run().catch(console.error);
