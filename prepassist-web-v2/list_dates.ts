import * as admin from 'firebase-admin';
import fs from 'fs';

const serviceAccount = JSON.parse(fs.readFileSync('./gcp-key.json', 'utf8'));

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

async function listDates() {
  const snap = await db.collection("current_affairs").select("publishDate").get();
  if (snap.empty) {
    console.log("No data found.");
    return;
  }
  const dates = new Set();
  snap.forEach(doc => {
    dates.add(doc.data().publishDate);
  });
  console.log("Available Dates in DB:", Array.from(dates).sort());
}
listDates();
