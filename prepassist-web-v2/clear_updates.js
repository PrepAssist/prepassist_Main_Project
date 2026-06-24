const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   await db.collection('cloud_notes').doc('local_mqrrerfg').update({
       hasUpdates: false,
       updatesList: []
   });
   console.log("Cleared updates for upsc_core_foundations_guide");
}
run().catch(console.error);
