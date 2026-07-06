require('dotenv').config({ path: '.env.local' });
const admin = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n')
        })
    });
}
const db = getFirestore();
async function run() {
  const snap = await db.collection("cloud_notes").limit(1).get();
  const batch = db.batch();
  let count = 0;
  snap.docs.forEach(doc => {
    batch.update(doc.ref, { lastSyncDate: null });
    count++;
  });
  if (count > 0) {
      await batch.commit();
      console.log(`Successfully bypassed the 24-hour lock for ${count} note!`);
  } else {
      console.log("No notes found.");
  }
}
run();
