import * as admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { getPack } from './pricing-catalog';

if (!admin.apps.length) {
  const serviceAccountPath = path.resolve(process.cwd(), 'gcp-key.json');
  let credential;

  if (fs.existsSync(serviceAccountPath)) {
    const fileContent = fs.readFileSync(serviceAccountPath, 'utf8');
    credential = admin.credential.cert(JSON.parse(fileContent));
  } else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    credential = admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY));
  } else if (process.env.GCP_PRIVATE_KEY && process.env.GCP_CLIENT_EMAIL && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
    credential = admin.credential.cert({
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      clientEmail: process.env.GCP_CLIENT_EMAIL,
      privateKey: process.env.GCP_PRIVATE_KEY.replace(/\\n/g, '\n'),
    });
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

/**
 * Server-side Firebase Admin equivalent of deductCredit.
 * Deducts credit atomically and adds a credit_usage log using Admin SDK to avoid client offline socket issues on the server.
 */
export const deductCreditAdmin = async (userId: string, cost: number, featureName: string = "Core API Generation"): Promise<void> => {
  if (!adminDb) {
    throw new Error("Admin Firestore database is not initialized.");
  }

  const userRef = adminDb.collection("users").doc(userId);
  const snap = await userRef.get();

  if (!snap.exists) {
    throw new Error("Credit Profile missing. Please reload the dashboard.");
  }

  const data = snap.data();
  const currentCredits = data?.credits ?? 0;
  if (currentCredits < cost) {
    throw new Error("INSUFFICIENT_CREDITS");
  }

  // Deduct atomically
  await userRef.update({
    credits: admin.firestore.FieldValue.increment(-cost)
  });

  // Emit absolute persistent telemetry receipt
  try {
    await userRef.collection("credit_usage").add({
      userId,
      cost,
      featureName,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
  } catch (e) {
    console.error("[Telemetry Fault] Core usage mapping failed.", e);
  }
};

interface GrantResult {
  applied: boolean;      // false if already processed (idempotent no-op)
  credits: number;
  tier?: string;
}

/**
 * Grants a purchase to a user based on a packId + verified paymentId.
 * Safe to call multiple times with the same paymentId.
 */
export async function grantPurchaseAdmin(params: {
  userId: string;
  packId: string;
  paymentId: string;
  amountPaise: number;
}): Promise<GrantResult> {
  const { userId, packId, paymentId, amountPaise } = params;

  if (!adminDb) {
    throw new Error("Admin Firestore database is not initialized.");
  }

  const pack = getPack(packId);
  if (!pack) throw new Error(`Unknown packId: ${packId}`);

  // Defense in depth: the amount Razorpay actually captured must match the
  // catalog price. If it doesn't, refuse to grant.
  if (amountPaise !== pack.amountPaise) {
    throw new Error(
      `Amount mismatch for pack ${packId}: captured ${amountPaise}, expected ${pack.amountPaise}`
    );
  }

  const userRef = adminDb.collection('users').doc(userId);
  const txRef = userRef.collection('transactions').doc(paymentId);

  return adminDb.runTransaction(async (t: admin.firestore.Transaction) => {
    const [userSnap, txSnap] = (await Promise.all([t.get(userRef), t.get(txRef)])) as any;

    if (txSnap.exists) {
      // Already processed — idempotent no-op.
      return { applied: false, credits: pack.credits, tier: pack.tier };
    }
    if (!userSnap.exists) {
      throw new Error(`User ${userId} not found while granting purchase.`);
    }

    const update: any = {
      credits: admin.firestore.FieldValue.increment(pack.credits),
    };
    if (pack.tier) update.tier = pack.tier;
    if (pack.unlocksCloudVault) update.hasCloudNotes = true;

    t.update(userRef, update);

    // Ledger receipt (doc id = paymentId → guarantees idempotency).
    t.set(txRef, {
      userId,
      amount: pack.credits,
      costINR: amountPaise / 100,
      planName: pack.label,
      status: 'Success',
      paymentId,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { applied: true, credits: pack.credits, tier: pack.tier };
  });
}


