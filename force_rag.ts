import * as admin from 'firebase-admin';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
            clientEmail: process.env.GCP_CLIENT_EMAIL,
            privateKey: process.env.GCP_PRIVATE_KEY?.replace(/\\n/g, '\n'),
        })
    });
}
const db = admin.firestore();

async function run() {
   try {
      const snap = await db.collection("cloud_notes").where("isStaged", "==", false).get();
      console.log(`Found ${snap.size} core notes.`);
      const batch = db.batch();
      let count = 0;
      snap.docs.forEach(doc => {
         const data = doc.data();
         if (!data.hasUpdates) {
             batch.update(doc.ref, { lastRAGSyncDate: 0 });
             count++;
         }
      });
      if (count > 0) {
         await batch.commit();
         console.log(`Reset lastRAGSyncDate for ${count} notes!`);
      } else {
         console.log('No notes to reset.');
      }
   } catch(e) {
      console.error(e);
   }
}
run();
