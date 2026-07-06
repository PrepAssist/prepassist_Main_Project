const admin = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");
if (!admin.apps.length) admin.initializeApp({ projectId: "demo" });
const db = getFirestore();
async function run() {
  await db.collection("cloud_notes").add({
    title: "Test Note for RAG Engine",
    content: "This is a brand new test note created to verify the RAG pipeline processes 1 item successfully.",
    createdAt: new Date().toISOString(),
    isStaged: false,
    synced: false,
    // explicitly do not set lastSyncDate, so it is picked up immediately!
  });
  console.log("Successfully inserted test note!");
}
run();
