import * as admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';

if (!admin.apps.length) {
  const serviceAccountPath = path.resolve(process.cwd(), 'gcp-key.json');
  let credential;

  if (fs.existsSync(serviceAccountPath)) {
    const fileContent = fs.readFileSync(serviceAccountPath, 'utf8');
    credential = admin.credential.cert(JSON.parse(fileContent));
  } else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    credential = admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY));
  }

  if (credential) {
    admin.initializeApp({
      credential,
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
    });
  }
}

let adminDb: admin.firestore.Firestore | any = null;
let adminAuth: admin.auth.Auth | any = null;
let adminStorage: admin.storage.Storage | any = null;

try {
  adminDb = admin.firestore();
  adminAuth = admin.auth();
  adminStorage = admin.storage();
} catch (e) {
  console.warn("Firebase Admin failed to initialize during build. Ensure FIREBASE_SERVICE_ACCOUNT_KEY is set in Vercel.");
}

export { adminDb, adminAuth, adminStorage };
