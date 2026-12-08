import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { encryptDeviceToken, normalizePhoneE164 } from "@/lib/trusted-device";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("Authorization");
    const idToken = authHeader?.split("Bearer ")[1];

    if (!idToken) {
      return NextResponse.json({ success: false, error: "Missing authorization token." }, { status: 401 });
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json({ success: false, error: "Authentication service unavailable." }, { status: 503 });
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken, true);
    } catch {
      return NextResponse.json({ success: false, error: "Invalid or expired session token." }, { status: 401 });
    }

    const userRecord = await adminAuth.getUser(decoded.uid);
    const verifiedPhone = normalizePhoneE164(userRecord?.phoneNumber || decoded.phone_number || "");
    if (!verifiedPhone || verifiedPhone.replace(/\D/g, "").length < 10) {
      return NextResponse.json(
        { success: false, error: "A verified phone number is required to trust this device." },
        { status: 403 }
      );
    }

    const { token: deviceToken, payload } = encryptDeviceToken(decoded.uid, verifiedPhone);

    await adminDb.collection("trusted_devices").doc(payload.jti).set({
      jti: payload.jti,
      uid: payload.uid,
      phone: payload.phone,
      userAgent: (req.headers.get("user-agent") || "").slice(0, 256),
      createdAt: payload.iat,
      lastUsedAt: payload.iat,
      expiresAt: payload.exp,
      revoked: false,
    });

    return NextResponse.json({
      success: true,
      deviceToken,
      expiresAt: payload.exp,
    });
  } catch (error: any) {
    console.error("[Trusted Device Issue Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to issue trusted device token." },
      { status: 500 }
    );
  }
}
