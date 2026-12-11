import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!idToken || !adminAuth || !adminDb) {
      return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(idToken).catch(() => null);
    if (!decoded?.uid) {
      return NextResponse.json({ success: false, error: "Invalid session token." }, { status: 401 });
    }

    const tdSnap = await adminDb.collection("trusted_devices").where("uid", "==", decoded.uid).get();
    if (!tdSnap.empty) {
      const batch = adminDb.batch();
      tdSnap.docs.forEach((d: any) => batch.update(d.ref, { revoked: true, revokedAt: Date.now() }));
      await batch.commit();
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to revoke trusted devices." }, { status: 500 });
  }
}
