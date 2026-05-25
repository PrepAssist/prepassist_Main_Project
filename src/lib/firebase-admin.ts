import * as admin from 'firebase-admin';
import path from 'path';

if (!admin.apps.length) {
  try {
    const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS 
      ? path.resolve(process.cwd(), 'prepassist-web-v2', process.env.GOOGLE_APPLICATION_CREDENTIALS)
      : path.resolve(process.cwd(), 'prepassist-web-v2/gcp-key.json');

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccountPath),
    });
  } catch (error) {
    console.error('Firebase admin initialization error', error);
  }
}

export const adminAuth = admin.auth();
export const adminDb = admin.firestore();
export const adminStorage = admin.storage();

