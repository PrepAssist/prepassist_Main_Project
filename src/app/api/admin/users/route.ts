import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (!adminAuth && !adminDb) {
      return NextResponse.json({ success: false, error: "Firebase Admin SDK is not configured." }, { status: 503 });
    }

    // 1. Fetch Users from Firebase Auth with fallback
    let authUsers: any[] = [];
    if (adminAuth) {
      try {
        const listUsersResult = await adminAuth.listUsers(1000);
        authUsers = listUsersResult.users || [];
      } catch (authErr: any) {
        console.warn("Auth listUsers failed, falling back to Firestore users:", authErr.message);
      }
    }

    // 2. Fetch Users from Firestore for metadata (credits, tier, role, etc)
    const firestoreUsers = new Map();
    if (adminDb) {
      try {
        const firestoreUsersSnap = await adminDb.collection("users").get();
        firestoreUsersSnap.forEach((doc: any) => {
          firestoreUsers.set(doc.id, { id: doc.id, ...doc.data() });
        });
      } catch (dbErr: any) {
        console.warn("Firestore users query failed:", dbErr.message);
      }
    }

    // 3. Intelligently merge datasets (Auth + Firestore)
    const mergedMap = new Map();

    // Map Auth users
    authUsers.forEach((userRecord: any) => {
      const fsData = firestoreUsers.get(userRecord.uid) || {};
      mergedMap.set(userRecord.uid, {
        id: userRecord.uid,
        email: userRecord.email || fsData.email || "",
        fullName: userRecord.displayName || fsData.fullName || null,
        phoneNumber: fsData.phoneNumber || userRecord.phoneNumber || null,
        credits: fsData.credits ?? 0,
        role: fsData.role || "user",
        tier: fsData.tier || "free",
        hasCloudNotes: fsData.hasCloudNotes || false,
        createdAt: fsData.createdAt || userRecord.metadata?.creationTime,
        lastSignInTime: userRecord.metadata?.lastSignInTime || fsData.lastSignInTime || null,
      });
    });

    // Append Firestore users that might not be in Auth list (e.g. legacy/synced records)
    firestoreUsers.forEach((fsData: any, uid: string) => {
      if (!mergedMap.has(uid)) {
        mergedMap.set(uid, {
          id: uid,
          email: fsData.email || "",
          fullName: fsData.fullName || null,
          phoneNumber: fsData.phoneNumber || null,
          credits: fsData.credits ?? 0,
          role: fsData.role || "user",
          tier: fsData.tier || "free",
          hasCloudNotes: fsData.hasCloudNotes || false,
          createdAt: fsData.createdAt || new Date().toISOString(),
          lastSignInTime: fsData.lastSignInTime || null,
        });
      }
    });

    return NextResponse.json({ success: true, users: Array.from(mergedMap.values()) });
  } catch (error: any) {
    console.error("Error fetching unified users:", error);
    return NextResponse.json({ success: false, error: error.message || "Failed to fetch users" }, { status: 500 });
  }
}
