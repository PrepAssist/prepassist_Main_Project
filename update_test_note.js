const admin = require('firebase-admin');
const fs = require('fs');

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

async function run() {
   await db.collection('cloud_notes').doc('test_master_note_123').update({
       userId: "cae718e8-5fc5-454a-870e-ca884b878f16",
       hasUpdates: false,
       updatesList: []
   });
   console.log("Updated userId");
}
run().catch(console.error);
