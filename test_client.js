require('dotenv').config({ path: '.env.local' });
const { initializeApp } = require('firebase/app');
const { getStorage, ref, uploadBytes } = require('firebase/storage');
const { getFirestore, doc, onSnapshot, setDoc } = require('firebase/firestore');
const fs = require('fs');

const { getAuth, signInAnonymously } = require('firebase/auth');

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
const storage = getStorage(app);
const auth = getAuth(app);

async function testExtraction() {
  console.log("Starting test...");
  await signInAnonymously(auth);
  console.log("Signed in anonymously.");
  const jobId = `job_test_${Date.now()}`;
  const userId = 'guest_test';
  
  // Create job doc
  console.log("Creating Firestore job document...");
  await setDoc(doc(db, 'quiz_jobs', jobId), {
    status: 'PENDING',
    userId,
    createdAt: Date.now()
  });

  // Read PDF file
  const filePath = "/Users/praneeth/Downloads/1_CURRENT_AFFAIRS_JANUARY_2025 - converted.pdf";
  const fileBuffer = fs.readFileSync(filePath);
  
  // Convert Node Buffer to Uint8Array for Firebase Storage
  const uint8Array = new Uint8Array(fileBuffer);
  
  // Upload to Storage
  console.log(`Uploading PDF to Storage: extract-quiz/${userId}/English/${jobId}.pdf`);
  const storageRef = ref(storage, `extract-quiz/${userId}/English/${jobId}.pdf`);
  await uploadBytes(storageRef, uint8Array, { contentType: 'application/pdf' });
  console.log("Upload complete. Waiting for Cloud Function to process...");

  // Listen for results
  const unsubscribe = onSnapshot(doc(db, 'quiz_jobs', jobId), (docSnap) => {
    if (docSnap.exists()) {
      const data = docSnap.data();
      console.log(`[Status Update] ${data.status}`);
      if (data.status === 'COMPLETE') {
        console.log(`\n🎉 SUCCESS! Generated ${data.results.length} questions!`);
        console.log("First question preview:", data.results[0]?.questionText);
        unsubscribe();
        process.exit(0);
      } else if (data.status === 'FAILED') {
        console.error(`\n❌ FAILED! Error: ${data.error}`);
        unsubscribe();
        process.exit(1);
      }
    }
  });
}

testExtraction().catch(console.error);
