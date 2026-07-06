import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { adminDb } from './src/lib/firebase-admin';

async function run() {
    const doc = await adminDb.collection("cloud_notes").doc("local_mq6a6xa2").get();
    const data = doc.data();
    console.log(`Updates List Titles:`);
    data?.updatesList?.forEach(u => console.log(`- ${u.title}`));
}
run().catch(console.error);
