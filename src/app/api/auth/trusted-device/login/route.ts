import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { decryptDeviceToken, normalizePhoneE164 } from "@/lib/trusted-device";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    const { phoneNumber, deviceToken } = body || {};
    if (!phoneNumber || typeof phoneNumber !== "string" || !deviceToken || typeof deviceToken !== "string") {
      return NextResponse.json(
        { success: false, fallbackToOtp: true, error: "Phone number and device token are required." },
        { status: 400 }
      );
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json(
        { success: false, fallbackToOtp: true, error: "Authentication service unavailable." },
        { status: 503 }
      );
    }

    const payload = decryptDeviceToken(deviceToken);
    if (!payload) {
      return NextResponse.json(
        { success: false, fallbackToOtp: true, clearToken: true, error: "Trusted device token expired or invalid." },
        { status: 401 }
      );
    }

    const submittedPhone = normalizePhoneE164(phoneNumber);
    if (!submittedPhone || submittedPhone !== payload.phone) {
      return NextResponse.json(
        { success: false, fallbackToOtp: true, clearToken: false, error: "Phone number does not match trusted device." },
        { status: 401 }
      );
    }

    const deviceRef = adminDb.collection("trusted_devices").doc(payload.jti);
    const deviceSnap = await deviceRef.get();
    if (!deviceSnap.exists) {
      return NextResponse.json(
        { success: false, fallbackToOtp: true, clearToken: true, error: "Trusted device record not found." },
        { status: 401 }
      );
    }

    const deviceData = deviceSnap.data();
    if (deviceData?.revoked === true || deviceData?.uid !== payload.uid || deviceData?.phone !== payload.phone) {
      return NextResponse.json(
        { success: false, fallbackToOtp: true, clearToken: true, error: "Trusted device has been revoked." },
        { status: 401 }
      );
    }

    // Verify Firebase Auth user still exists, is active, and owns the same phone number
    const userRecord = await adminAuth.getUser(payload.uid);
    if (userRecord.disabled) {
      return NextResponse.json(
        { success: false, fallbackToOtp: false, clearToken: true, error: "This account has been disabled." },
        { status: 403 }
      );
    }

    const authPhone = normalizePhoneE164(userRecord.phoneNumber || "");
    if (!authPhone || authPhone !== payload.phone) {
      return NextResponse.json(
        { success: false, fallbackToOtp: true, clearToken: true, error: "Phone number binding changed. Please verify via OTP." },
        { status: 401 }
      );
    }

    const customToken = await adminAuth.createCustomToken(payload.uid, {
      trustedDevice: true,
    });

    await deviceRef.update({
      lastUsedAt: Date.now(),
    });

    return NextResponse.json({
      success: true,
      customToken,
    });
  } catch (error: any) {
    console.error("[Trusted Device Login Error]:", error);
    return NextResponse.json(
      { success: false, fallbackToOtp: true, error: error.message || "Trusted device authentication failed." },
      { status: 500 }
    );
  }
}
