import * as admin from 'firebase-admin';
import path from 'path';

if (!admin.apps.length) {
  try {
    const privateKey = process.env.GCP_PRIVATE_KEY;
    const clientEmail = process.env.GCP_CLIENT_EMAIL;
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

    if (privateKey && clientEmail && projectId) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey: privateKey.replace(/\\n/g, '\n'),
        }),
      });
    } else {
      // Fallback to local service account file path
      const credentialsFile = process.env.GOOGLE_APPLICATION_CREDENTIALS || 'gcp-key.json';
      const serviceAccountPath = path.isAbsolute(credentialsFile)
        ? credentialsFile
        : path.resolve(process.cwd(), credentialsFile);

      admin.initializeApp({
        credential: admin.credential.cert(serviceAccountPath),
      });
    }
  } catch (error) {
    console.error('Firebase admin initialization error', error);
  }
}

export const adminAuth = admin.auth();
export const adminDb = admin.firestore();
export const adminStorage = admin.storage();

