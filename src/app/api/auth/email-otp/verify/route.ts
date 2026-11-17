import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Invalid request body format." }, { status: 400 });
    }

    const { email, otp } = body;

    if (!email || typeof email !== "string" || !otp || (typeof otp !== "string" && typeof otp !== "number")) {
      return NextResponse.json({ success: false, error: "Valid email and verification code are required." }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    // Strict 6-digit validation before consuming database resources
    if (!/^\d{6}$/.test(cleanOtp)) {
      return NextResponse.json({ success: false, error: "Verification code must be exactly 6 digits." }, { status: 400 });
    }

    if (!adminDb) {
      return NextResponse.json({ success: false, error: "Database service unavailable." }, { status: 503 });
    }

    const docRef = adminDb.collection("email_otps").doc(cleanEmail);
    const newVerificationToken = crypto.randomBytes(32).toString("hex");

    let status = 200;
    let resultPayload: any = null;

    // Atomically check attempt limit, validate challenge, and update verification state
    await adminDb.runTransaction(async (transaction: any) => {
      const docSnap = await transaction.get(docRef);

      if (!docSnap.exists) {
        status = 404;
        resultPayload = { 
          success: false, 
          error: "No active verification code found for this email. Please request a new one." 
        };
        return;
      }

      const data = docSnap.data();

      // 1. Check attempts limit first across all branches (max 5)
      if ((data?.attempts || 0) >= 5) {
        status = 429;
        resultPayload = { 
          success: false, 
          error: "Maximum verification attempts exceeded. Please request a new code." 
        };
        return;
      }

      // 2. Check if already verified — return existing token idempotent ONLY if the correct OTP was submitted
      if (data?.verified && data?.verificationToken) {
        const submittedHash = crypto.createHash("sha256").update(cleanOtp).digest("hex");
        const storedHash = data?.otpHash || (data?.otp ? crypto.createHash("sha256").update(String(data.otp)).digest("hex") : "");
        const matches = Boolean(
          storedHash && 
          submittedHash.length === storedHash.length && 
          crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(storedHash))
        );

        if (matches) {
          if (Date.now() - (data?.verifiedAt || 0) < 10 * 60 * 1000) {
            status = 200;
            resultPayload = {
              success: true,
              message: "Email already verified!",
              verificationToken: data.verificationToken,
            };
            return;
          } else {
            status = 410;
            resultPayload = {
              success: false,
              error: "Email verification token has expired. Please request a new code."
            };
            return;
          }
        } else {
          // Increment attempt count on mismatched recovery guess
          transaction.update(docRef, {
            attempts: (data?.attempts || 0) + 1
          });
          status = 400;
          resultPayload = {
            success: false,
            error: "Incorrect verification code. Please check and try again."
          };
          return;
        }
      }

      // 3. Check expiration
      if (!data?.expiresAt || typeof data.expiresAt !== "number" || Date.now() > data.expiresAt) {
        status = 410;
        resultPayload = { 
          success: false, 
          error: "Verification code has expired. Please request a new one." 
        };
        return;
      }

      // Timing-safe constant-time OTP comparison
      const expectedBuffer = Buffer.from(String(data?.otp || ""));
      const inputBuffer = Buffer.from(cleanOtp);
      const isMatch = expectedBuffer.length === inputBuffer.length && crypto.timingSafeEqual(expectedBuffer, inputBuffer);

      if (!isMatch) {
        transaction.update(docRef, {
          attempts: (data?.attempts || 0) + 1
        });
        status = 400;
        resultPayload = { 
          success: false, 
          error: "Incorrect verification code. Please check and try again." 
        };
        return;
      }

      // Atomically mark verified, consume plaintext OTP code to prevent replay, and store hash & token
      const otpHash = crypto.createHash("sha256").update(cleanOtp).digest("hex");
      transaction.update(docRef, {
        verified: true,
        verifiedAt: Date.now(),
        verificationToken: newVerificationToken,
        otp: null, // Plaintext OTP erased from database
        otpHash,   // Retain one-way hash strictly for bounded idempotent retry recovery
      });

      status = 200;
      resultPayload = {
        success: true,
        message: "Email verified successfully!",
        verificationToken: newVerificationToken,
      };
    });

    return NextResponse.json(resultPayload, { status });
  } catch (error: any) {
    console.error("[Email OTP Verify Error]:", error);
    return NextResponse.json({
      success: false,
      error: error.message || "Failed to verify email code."
    }, { status: 500 });
  }
}
