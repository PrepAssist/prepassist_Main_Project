import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { normalizePhoneE164 } from "@/lib/trusted-device";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!idToken || !adminAuth || !adminDb) {
      return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(idToken, true).catch(() => null);
    if (!decoded?.uid) {
      return NextResponse.json({ success: false, error: "Invalid session token." }, { status: 401 });
    }

    const userRecord = await adminAuth.getUser(decoded.uid);
    const newE164 = normalizePhoneE164(userRecord.phoneNumber || "");
    if (!newE164 || newE164.replace(/\D/g, "").length < 10) {
      return NextResponse.json({ success: false, error: "No verified phone number found on account." }, { status: 400 });
    }

    const tenDigits = newE164.replace(/\D/g, "").slice(-10);
    const userRef = adminDb.collection("users").doc(decoded.uid);
    const newRegRef = adminDb.collection("phone_registry").doc(newE164);

    let conflict = false;
    await adminDb.runTransaction(async (tx: any) => {
      const [userSnap, newRegSnap] = await Promise.all([tx.get(userRef), tx.get(newRegRef)]);
      if (newRegSnap.exists && newRegSnap.data()?.uid && newRegSnap.data()?.uid !== decoded.uid) {
        conflict = true;
        return;
      }

      const oldPhoneRaw = userSnap.exists ? (userSnap.data()?.phoneNumber || userSnap.data()?.phone || "") : "";
      const oldE164 = oldPhoneRaw ? normalizePhoneE164(String(oldPhoneRaw)) : "";
      if (oldE164 && oldE164 === newE164) {
        // Same number already saved
      } else if (oldE164 && oldE164 !== newE164) {
        tx.delete(adminDb.collection("phone_registry").doc(oldE164));
      }

      tx.set(newRegRef, { uid: decoded.uid, phone: newE164, updatedAt: Date.now() }, { merge: true });
      tx.set(userRef, { phoneNumber: newE164, phone: tenDigits, phoneVerified: true, updatedAt: Date.now() }, { merge: true });
    });

    if (conflict) {
      return NextResponse.json({ success: false, error: "This number is already used by another account." }, { status: 409 });
    }

    // Revoke existing trusted devices for this user when phone changes
    const tdSnap = await adminDb.collection("trusted_devices").where("uid", "==", decoded.uid).get();
    if (!tdSnap.empty) {
      const batch = adminDb.batch();
      tdSnap.docs.forEach((d: any) => batch.update(d.ref, { revoked: true, revokedAt: Date.now() }));
      await batch.commit();
    }

    return NextResponse.json({ success: true, phoneNumber: newE164, phone: tenDigits });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : "Failed to update phone.";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
