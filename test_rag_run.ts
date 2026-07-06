import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { getAuth } from 'firebase-admin/auth';
import * as admin from 'firebase-admin';

// Need to initialize firebase-admin
try {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY as string);
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
} catch (e) {
  // Already init
}

async function run() {
    try {
        const token = await getAuth().createCustomToken("1");
        console.log("Got token length:", token.length);
        
        // This won't work easily to call localhost endpoint with custom token if the endpoint requires ID token.
        // Wait, the API endpoint api/admin/rag-sync/route.ts verifies with checkAdminSecret!
        // It doesn't need Firebase Auth token! It needs Admin Secret!
    } catch(e) { console.error(e); }
}
run();
