const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   const snap = await db.collection('cloud_notes').where('isStaged', '==', false).get();
   snap.forEach(d => {
       const data = d.data();
       if (data.title && data.title.includes('core foundations')) {
           console.log("Found:", data.title);
           console.log("Updates List:", data.updatesList?.map(u => u.title));
       }
   });
}
run().catch(console.error);
