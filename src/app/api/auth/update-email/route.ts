import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!idToken || !adminAuth || !adminDb) {
      console.warn("[update-email] 401 missing_token_or_admin", { hasToken: Boolean(idToken), hasAdmin: Boolean(adminAuth && adminDb) });
      return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
    }

    let decoded: any = null;
    try {
      decoded = await adminAuth.verifyIdToken(idToken, true);
    } catch (tokenErr: any) {
      console.warn("[update-email] 401 verifyIdToken_failed", { code: tokenErr?.code, message: tokenErr?.message });
      return NextResponse.json({ success: false, error: "Invalid session token." }, { status: 401 });
    }
    if (!decoded?.uid) {
      console.warn("[update-email] 401 decoded_uid_missing");
      return NextResponse.json({ success: false, error: "Invalid session token." }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const verificationToken = typeof body?.verificationToken === "string" ? body.verificationToken.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !verificationToken) {
      return NextResponse.json({ success: false, error: "Valid email and verification token are required." }, { status: 400 });
    }

    const userRecord = await adminAuth.getUser(decoded.uid);
    const hasPasswordProvider = userRecord.providerData.some((p: any) => p.providerId === "password");
    if (!hasPasswordProvider) {
      return NextResponse.json(
        { success: false, error: "Google and Apple accounts cannot change their sign-in email." },
        { status: 403 }
      );
    }

    if ((userRecord.email || "").trim().toLowerCase() === email) {
      return NextResponse.json({ success: false, error: "This is already your email." }, { status: 400 });
    }

    const otpRef = adminDb.collection("email_otps").doc(email);
    const otpValid = await adminDb.runTransaction(async (tx: any) => {
      const otpSnap = await tx.get(otpRef);
      const otpData = otpSnap.data();
      if (!otpSnap.exists || !otpData?.verified || otpData?.verificationToken !== verificationToken) {
        return false;
      }
      if (otpData?.verifiedAt && Date.now() - otpData.verifiedAt > 10 * 60 * 1000) {
        return false;
      }
      if (otpData?.uid && otpData.uid !== decoded.uid) {
        return false;
      }
      tx.delete(otpRef);
      return true;
    });

    if (!otpValid) {
      return NextResponse.json({ success: false, error: "Email verification expired or invalid." }, { status: 403 });
    }

    await adminAuth.updateUser(decoded.uid, { email, emailVerified: true });
    await adminDb.collection("users").doc(decoded.uid).set(
      { email, emailVerified: true, updatedAt: Date.now() },
      { merge: true }
    );
    await adminAuth.revokeRefreshTokens(decoded.uid);
    const customToken = await adminAuth.createCustomToken(decoded.uid);

    return NextResponse.json({ success: true, email, customToken });
  } catch (err: any) {
    if (err?.code === "auth/email-already-exists") {
      return NextResponse.json(
        { success: false, error: "This email is already used by another account." },
        { status: 409 }
      );
    }
    const msg = err instanceof Error ? err.message : "Failed to update email.";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }
}
