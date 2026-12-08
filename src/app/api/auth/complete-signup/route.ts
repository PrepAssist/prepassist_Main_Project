import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { sendWelcomeEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.split("Bearer ")[1];

    if (!token) {
      return NextResponse.json({ success: false, error: "Missing authorization token." }, { status: 401 });
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json({ success: false, error: "Authentication service unavailable." }, { status: 503 });
    }

    // Verify client Firebase token with checkRevoked: true
    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(token, true);
    } catch (tokenErr: any) {
      return NextResponse.json({ success: false, error: "Invalid or expired session token." }, { status: 401 });
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Invalid request body format." }, { status: 400 });
    }

    const { fullName, phoneNumber, city, emailVerificationToken } = body;
    
    // Retrieve user record from Firebase Auth to support email fallback and strict phone matching
    let userRecord: any = null;
    try {
      userRecord = await adminAuth.getUser(decoded.uid);
    } catch (uErr) {
      console.error("[Complete Signup] Failed to retrieve user record:", uErr);
      return NextResponse.json({ success: false, error: "Unable to verify user record." }, { status: 403 });
    }

    let email = decoded.email || "";
    if (!email && userRecord?.email) {
      email = userRecord.email;
    }
    if (!email && body.email) {
      const candidateEmail = String(body.email).trim().toLowerCase();
      if (
        userRecord?.email?.toLowerCase() === candidateEmail ||
        userRecord?.providerData?.some((p: any) => p.email?.toLowerCase() === candidateEmail)
      ) {
        email = candidateEmail;
      }
    }

    if (!email) {
      return NextResponse.json({ success: false, error: "User email not found in token or user record." }, { status: 400 });
    }

    const isGoogleVerified =
      userRecord?.emailVerified === true &&
      Array.isArray(userRecord?.providerData) &&
      userRecord.providerData.some((p: any) => p.providerId === "google.com");

    if (!isGoogleVerified && (!emailVerificationToken || typeof emailVerificationToken !== "string")) {
      return NextResponse.json({ success: false, error: "Email verification proof is missing." }, { status: 400 });
    }

    // Server-side verification check: Verify email was validated via OTP and matches session token
    const cleanEmail = email.trim().toLowerCase();
    const otpDocRef = adminDb.collection("email_otps").doc(cleanEmail);

    const normalizePhone = (p: string) => {
      const d = p.replace(/\D/g, "");
      if (d.length === 12 && d.startsWith("91")) return d.slice(2);
      if (d.length === 11 && d.startsWith("0")) return d.slice(1);
      return d;
    };

    const cleanPhone = normalizePhone(phoneNumber || "");
    if (cleanPhone.length !== 10) {
      return NextResponse.json({
        success: false,
        error: "A valid 10-digit mobile number is required."
      }, { status: 400 });
    }

    const cleanName = (fullName || decoded.name || email.split("@")[0]).trim();

    // Verify phone ownership strictly against the authenticated Firebase User record (prevent suffix spoofing)
    const authPhone = normalizePhone(userRecord.phoneNumber || "");
    let verifiedPhone = "";
    if (authPhone.length === 10 && authPhone === cleanPhone) {
      verifiedPhone = userRecord.phoneNumber || `+91${cleanPhone}`;
    }

    if (!verifiedPhone) {
      return NextResponse.json({
        success: false,
        error: "Mobile number is not verified with Firebase Auth. Both Email and Mobile must be verified."
      }, { status: 403 });
    }

    // Check for server-authenticated resumable synchronization if previous attempt succeeded in database
    const userRef = adminDb.collection("users").doc(decoded.uid);
    const syncDocRef = adminDb.collection("server_auth_sync").doc(decoded.uid);
    const syncSnap = await syncDocRef.get();

    if (syncSnap.exists) {
      const syncData = syncSnap.data();
      let authSyncOk = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await adminAuth.updateUser(decoded.uid, {
            displayName: syncData?.fullName || cleanName,
            emailVerified: true,
          });
          authSyncOk = true;
          break;
        } catch (authErr) {
          await new Promise((res) => setTimeout(res, 200 * (attempt + 1)));
        }
      }

      if (authSyncOk) {
        // Complete any pending new-user welcome email before returning
        if (syncData?.isNewUser) {
          sendWelcomeEmail({
            to: cleanEmail,
            userName: syncData?.fullName || cleanName
          }).catch(err => console.error("[Complete Signup] Recovery welcome email error:", err));
        }

        // Clean up recovery evidence
        try {
          await syncDocRef.delete();
        } catch (delErr) {}

        return NextResponse.json({
          success: true,
          message: "Account verification and profile synchronization resumed successfully!"
        });
      }
    }

    // 1. Atomically validate email proof, consume OTP doc, and initialize user profile
    let isNewUserProfile = false;

    try {
      await adminDb.runTransaction(async (transaction: any) => {
        // Reset flag on each transaction retry attempt
        isNewUserProfile = false;

        if (!isGoogleVerified) {
          // Read OTP challenge
          const otpSnap = await transaction.get(otpDocRef);
          if (!otpSnap.exists) {
            throw new Error("No active email verification record found. Please verify your email OTP first.");
          }
          const otpData = otpSnap.data();
          if (!otpData?.verified) {
            throw new Error("Email OTP has not been verified.");
          }
          
          // Strict non-falsy verification of verificationToken matching stored proof
          const storedToken = otpData?.verificationToken;
          if (!storedToken || typeof storedToken !== "string" || storedToken !== emailVerificationToken) {
            throw new Error("Invalid or mismatched email verification token.");
          }

          // Enforce max 30-minute validity window on verified OTP proof
          const verifiedAt = otpData?.verifiedAt || otpData?.createdAt || 0;
          if (Date.now() - verifiedAt > 30 * 60 * 1000) {
            throw new Error("Email verification token has expired. Please verify your email again.");
          }
        }

        // Check user profile
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists) {
          isNewUserProfile = true;
          transaction.set(userRef, {
            userId: decoded.uid,
            email: cleanEmail,
            fullName: cleanName,
            phoneNumber: verifiedPhone,
            city: (city || "").trim(),
            emailVerified: true,
            phoneVerified: true,
            welcomeEmailSent: true, // Prevents duplicate welcome email from /api/email/welcome
            credits: 10,
            tier: "free",
            role: "student",
            createdAt: new Date().toISOString()
          });

          // Deterministic welcome grant record created in the exact same transaction to prevent duplicate logs
          const grantDocRef = userRef.collection("credit_usage").doc("welcome_grant");
          transaction.set(grantDocRef, {
            userId: decoded.uid,
            cost: -10, // Addition
            featureName: "New Student Welcome Grant",
            createdAt: new Date().toISOString()
          });
        } else {
          transaction.set(userRef, {
            email: cleanEmail,
            fullName: cleanName,
            phoneNumber: verifiedPhone,
            city: (city || "").trim(),
            emailVerified: true,
            phoneVerified: true,
          }, { merge: true });
        }

        // Atomically record server-only synchronization proof
        transaction.set(syncDocRef, {
          uid: decoded.uid,
          email: cleanEmail,
          fullName: cleanName,
          phoneNumber: verifiedPhone,
          isNewUser: isNewUserProfile,
          committedAt: Date.now()
        });

        // Sync phone_registry/{cleanPhone} for cross-platform availability fallback (matches mobile app)
        const registryRef = adminDb.collection("phone_registry").doc(cleanPhone);
        transaction.set(registryRef, {
          uid: decoded.uid,
          phone: verifiedPhone,
          updatedAt: Date.now(),
        }, { merge: true });

        // Atomically consume OTP challenge doc to prevent replay attacks
        if (!isGoogleVerified) {
          transaction.delete(otpDocRef);
        }
      });
    } catch (txError: any) {
      return NextResponse.json({
        success: false,
        error: txError.message || "Failed to verify credentials and complete registration."
      }, { status: 403 });
    }

    // 2. Mark emailVerified: true and set displayName in Firebase Auth only AFTER email proof transaction succeeds
    let authUpdateSucceeded = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await adminAuth.updateUser(decoded.uid, {
          displayName: cleanName,
          emailVerified: true,
        });
        authUpdateSucceeded = true;
        break;
      } catch (authUpdateErr) {
        if (attempt === 2) {
          console.error("[Complete Signup] Auth update failed after retries:", authUpdateErr);
        } else {
          await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
        }
      }
    }

    if (!authUpdateSucceeded) {
      return NextResponse.json({
        success: false,
        error: "Profile established, but failed to synchronize verified status with authentication server. Please refresh."
      }, { status: 500 });
    }

    // Clean up sync recovery record since Auth update fully succeeded
    try {
      await syncDocRef.delete();
    } catch (e) {}

    // 3. Send welcome email asynchronously if new user
    if (isNewUserProfile) {
      sendWelcomeEmail({
        to: cleanEmail,
        userName: cleanName
      }).catch(err => console.error("[Complete Signup] Welcome email error:", err));
    }

    return NextResponse.json({
      success: true,
      message: "Account creation and identity verification finalized successfully!"
    });
  } catch (error: any) {
    console.error("[Complete Signup Error]:", error);
    return NextResponse.json({
      success: false,
      error: error.message || "Failed to finalize account setup."
    }, { status: 500 });
  }
}
