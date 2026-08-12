import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';

export async function GET() {
  try {
    if (!adminAuth || !adminDb) {
      return NextResponse.json({ success: false, error: "Admin SDK not initialized" }, { status: 500 });
    }

    // 1. Fetch Users from Firebase Auth (up to 1000 initially for admin table)
    const listUsersResult = await adminAuth.listUsers(1000);
    const authUsers = listUsersResult.users;

    // 2. Fetch Users from Firestore for metadata (credits, tier, etc)
    const firestoreUsersSnap = await adminDb.collection("users").get();
    const firestoreUsers = new Map();
    
    firestoreUsersSnap.forEach((doc: any) => {
      firestoreUsers.set(doc.id, doc.data());
    });

    // 3. Merge Datasets intelligently
    const mergedUsers = authUsers.map((userRecord: any) => {
      const fsData = firestoreUsers.get(userRecord.uid) || {};
      
      return {
        id: userRecord.uid,
        email: userRecord.email || fsData.email || "",
        fullName: userRecord.displayName || fsData.fullName || null,
        phoneNumber: fsData.phoneNumber || userRecord.phoneNumber || null,
        credits: fsData.credits ?? 0,
        role: fsData.role || "user",
        tier: fsData.tier || "free",
        hasCloudNotes: fsData.hasCloudNotes || false,
        createdAt: fsData.createdAt || userRecord.metadata.creationTime,
      };
    });

    return NextResponse.json({ success: true, users: mergedUsers });
  } catch (error: any) {
    console.error("Error fetching unified users:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
