import { initializeApp } from 'firebase/app';
import { getFirestore, collectionGroup, query, limit, getDocs } from 'firebase/firestore';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function testIndex() {
  try {
    const q = query(collectionGroup(db, 'transactions'), limit(100));
    const snap = await getDocs(q);
    console.log("SUCCESS. Fetched", snap.size, "docs.");
  } catch (e: any) {
    console.error("ERROR:", e.message);
  }
  process.exit(0);
}

testIndex();
