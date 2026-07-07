import * as admin from 'firebase-admin';
import path from 'path';
import { getPack } from './pricing-catalog';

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

  return adminDb.runTransaction(async (t) => {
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


