import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';

const serviceAccount = JSON.parse(readFileSync('../serviceAccountKey.json', 'utf8'));
initializeApp({
  credential: cert(serviceAccount)
});
const db = getFirestore();

async function run() {
  const snap = await db.collection('upsc_keywords').limit(5).get();
  snap.forEach(doc => {
    const data = doc.data();
    console.log("Keyword:", data.keyword);
    console.log("Tags:", data.tags);
    console.log("Dimensions:", data.dimensions);
    console.log("---");
  });
}
run().catch(console.error);
