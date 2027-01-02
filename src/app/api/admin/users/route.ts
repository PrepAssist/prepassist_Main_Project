import { NextResponse } from 'next/server';
import { adminAuth, adminDb, adminStorage } from '@/lib/firebase-admin';
import { isAdminEmail } from '@/lib/rbac';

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

    const visibleUsers = Array.from(mergedMap.values()).filter(
      (u: any) => !isAdminEmail(u.email) && u.role !== 'admin'
    );
    return NextResponse.json({ success: true, users: visibleUsers });
  } catch (error: any) {
    console.error("Error fetching unified users:", error);
    return NextResponse.json({ success: false, error: error.message || "Failed to fetch users" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    if (!adminAuth && !adminDb) {
      return NextResponse.json({ success: false, error: "Firebase Admin SDK is not configured." }, { status: 503 });
    }

    const { userId, email } = await req.json();

    if (!userId) {
      return NextResponse.json({ success: false, error: "Target userId is required for deletion." }, { status: 400 });
    }

    const deletionSummary = {
      userId,
      email: email || null,
      authDeleted: false,
      firestoreUserDeleted: false,
      subcollectionsDeleted: [] as string[],
      linkedCollectionsPurged: [] as string[],
      storageBlobsDeleted: 0,
      errors: [] as string[],
    };

    // 1. Delete Firestore User Document & Subcollections
    if (adminDb) {
      try {
        const userDocRef = adminDb.collection("users").doc(userId);
        
        // List of all known subcollections under users/{userId}
        const subcollections = [
          "credit_usage",
          "transactions",
          "account_notifications",
          "daily_stats",
          "saved_articles",
          "rag_notes",
          "mindmaps",
          "test_series",
          "keyword_attendance",
          "notes",
          "cloud_notes",
        ];

        for (const subcol of subcollections) {
          try {
            const subSnap = await userDocRef.collection(subcol).get();
            if (!subSnap.empty) {
              const batch = adminDb.batch();
              subSnap.docs.forEach((d: any) => batch.delete(d.ref));
              await batch.commit();
              deletionSummary.subcollectionsDeleted.push(subcol);
            }
          } catch (subErr: any) {
            console.warn(`[Admin User Purge] Subcollection ${subcol} delete notice:`, subErr.message);
          }
        }

        // Try recursiveDelete if available in this firebase-admin version
        if (typeof adminDb.recursiveDelete === 'function') {
          try {
            await adminDb.recursiveDelete(userDocRef);
          } catch (_) {
            await userDocRef.delete();
          }
        } else {
          await userDocRef.delete();
        }

        deletionSummary.firestoreUserDeleted = true;
      } catch (fsErr: any) {
        deletionSummary.errors.push(`Firestore profile delete error: ${fsErr.message}`);
      }

      // 2. Delete linked documents in root collections (cloud_notes, saved_websites, quiz_results, rag_notes, payments)
      const rootCollectionsToClean = [
        { name: "cloud_notes", fields: ["userId", "email"] },
        { name: "saved_websites", fields: ["userId"] },
        { name: "quiz_results", fields: ["userId"] },
        { name: "rag_notes", fields: ["userId"] },
        { name: "payments", fields: ["userId", "email"] },
      ];

      for (const colConfig of rootCollectionsToClean) {
        try {
          const docsToDelete = new Set<string>();
          for (const field of colConfig.fields) {
            const val = field === "email" ? email : userId;
            if (val) {
              const snap = await adminDb.collection(colConfig.name).where(field, "==", val).get();
              snap.forEach((d: any) => docsToDelete.add(d.id));
            }
          }

          if (docsToDelete.size > 0) {
            const batch = adminDb.batch();
            docsToDelete.forEach((docId) => {
              batch.delete(adminDb.collection(colConfig.name).doc(docId));
            });
            await batch.commit();
            deletionSummary.linkedCollectionsPurged.push(`${colConfig.name} (${docsToDelete.size} records)`);
          }
        } catch (colErr: any) {
          console.warn(`[Admin User Purge] Root collection ${colConfig.name} purge notice:`, colErr.message);
        }
      }
    }

    // 3. Delete Firebase Storage Blobs (PDFs, Notes, Uploads)
    if (adminStorage) {
      try {
        const bucket = adminStorage.bucket();
        const prefixes = [`users/${userId}/`, `cloud_notes/${userId}/`, `notes/${userId}/`];
        
        for (const prefix of prefixes) {
          try {
            const [files] = await bucket.getFiles({ prefix });
            if (files && files.length > 0) {
              await Promise.all(files.map((file: any) => file.delete()));
              deletionSummary.storageBlobsDeleted += files.length;
            }
          } catch (fileErr: any) {
            console.warn(`[Admin User Purge] Storage prefix ${prefix} delete notice:`, fileErr.message);
          }
        }
      } catch (storageErr: any) {
        console.warn("[Admin User Purge] Storage bucket purge error:", storageErr.message);
      }
    }

    // 4. Delete Firebase Auth User Identity
    if (adminAuth) {
      try {
        await adminAuth.deleteUser(userId);
        deletionSummary.authDeleted = true;
      } catch (authErr: any) {
        // User may be a Firestore-only or legacy record
        if (authErr.code === 'auth/user-not-found') {
          deletionSummary.authDeleted = true;
        } else {
          deletionSummary.errors.push(`Auth user deletion error: ${authErr.message}`);
        }
      }
    }

    console.log(`[Admin User Purge] User ${userId} (${email || 'No email'}) purged:`, deletionSummary);

    return NextResponse.json({
      success: true,
      message: `User ${userId} and all associated records permanently purged.`,
      summary: deletionSummary,
    });
  } catch (error: any) {
    console.error("[Admin User Purge Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "Failed to purge user" }, { status: 500 });
  }
}
