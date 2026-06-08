const admin = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");
if (!admin.apps.length) admin.initializeApp({ projectId: "demo" });
const db = getFirestore();
async function run() {
  const snap = await db.collection("cloud_notes").limit(10).get();
  const batch = db.batch();
  snap.docs.forEach(doc => {
    batch.update(doc.ref, { lastSyncDate: null });
  });
  await batch.commit();
  console.log("Successfully wiped lastSyncDate for 10 notes!");
}
run();
