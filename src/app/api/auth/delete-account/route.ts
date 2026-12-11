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

    const uid = decoded.uid;
    const userRecord = await adminAuth.getUser(uid);
    const e164 = normalizePhoneE164(userRecord.phoneNumber || "");

    const batch = adminDb.batch();
    batch.delete(adminDb.collection("users").doc(uid));
    if (e164) {
      batch.delete(adminDb.collection("phone_registry").doc(e164));
    }

    const tdSnap = await adminDb.collection("trusted_devices").where("uid", "==", uid).get();
    tdSnap.docs.forEach((d: any) => batch.delete(d.ref));

    await batch.commit();
    await adminAuth.deleteUser(uid);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to delete account." }, { status: 500 });
  }
}
