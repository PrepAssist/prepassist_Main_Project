const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   const d1 = await db.collection('cloud_notes').doc('local_mqrrerfg').get();
   const d2 = await db.collection('cloud_notes').doc('local_mqrrdlmx').get();
   console.log("Core:", d1.data().content?.substring(0, 50));
   console.log("Raw:", d2.data().content?.substring(0, 50));
}
run().catch(console.error);
