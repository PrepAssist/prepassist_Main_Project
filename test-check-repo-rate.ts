import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const doc = await adminDb.collection("cloud_notes").doc("local_mq68fzeb").get();
    console.log(JSON.stringify(doc.data(), null, 2));
}
run().catch(console.error);
