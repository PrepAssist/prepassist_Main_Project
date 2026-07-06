const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   const snap = await db.collection('cloud_notes').orderBy('createdAt', 'desc').limit(10).get();
   snap.forEach(d => {
       const data = d.data();
       console.log(d.id, "=>", data.title, "| Staged:", data.isStaged, "| Updates:", data.updatesList ? data.updatesList.length : 0, "| Subject:", data.type);
   });
}
run().catch(console.error);
