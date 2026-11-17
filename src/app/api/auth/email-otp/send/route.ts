import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { sendOtpEmail } from "@/lib/email";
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

    const { email, fullName, purpose = "signup" } = body;

    if (!email || typeof email !== "string") {
      return NextResponse.json({ success: false, error: "Valid email address is required." }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    // RFC-compliant email regex that disallows forward slashes (which break Firestore doc paths)
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(cleanEmail) || cleanEmail.includes("/") || cleanEmail.length > 254) {
      return NextResponse.json({ success: false, error: "Please provide a valid email format." }, { status: 400 });
    }

    // Atomic IP-based rate limiting (max 5 requests per minute per network origin)
    // Prioritize platform-enforced trusted headers; rightmost proxy address if multiple; fallback to generic bucket
    const cfIp = req.headers.get("cf-connecting-ip");
    const realIp = req.headers.get("x-real-ip");
    const vercelIp = req.headers.get("x-vercel-forwarded-for");
    const rawForwarded = req.headers.get("x-forwarded-for");
    let trustedIp = cfIp || realIp || vercelIp;

    if (!trustedIp && rawForwarded) {
      const parts = rawForwarded.split(",").map((s) => s.trim()).filter(Boolean);
      trustedIp = parts[parts.length - 1] || null; // Rightmost proxy hop is set by immediate upstream
    }

    // Never skip rate limiting: fall back to a shared restricted bucket if headers are absent
    const limiterAddress = trustedIp || "untrusted_client_origin";
    const ipLimiterKey = crypto.createHash("sha256").update(limiterAddress).digest("hex").slice(0, 32);

    if (!adminDb) {
      return NextResponse.json({ success: false, error: "Database service unavailable." }, { status: 503 });
    }

    const ipRef = adminDb.collection("ip_rate_limits").doc(ipLimiterKey);
    const now = Date.now();
    let ipRateLimited = false;

    await adminDb.runTransaction(async (transaction: any) => {
      const ipSnap = await transaction.get(ipRef);
      if (ipSnap.exists) {
        const ipData = ipSnap.data();
        if (now - (ipData?.windowStart || 0) < 60000) {
          if ((ipData?.count || 0) >= 5) {
            ipRateLimited = true;
            return;
          }
          transaction.update(ipRef, { count: (ipData?.count || 0) + 1 });
        } else {
          transaction.set(ipRef, { windowStart: now, count: 1 });
        }
      } else {
        transaction.set(ipRef, { windowStart: now, count: 1 });
      }
    });

    if (ipRateLimited) {
      return NextResponse.json({
        success: false,
        error: "Too many verification requests from this network. Please wait a minute."
      }, { status: 429 });
    }

    // If purpose is signup, verify email is not already registered in Firebase Auth or Firestore
    if (purpose === "signup" && adminAuth && adminDb) {
      try {
        const existingUser = await adminAuth.getUserByEmail(cleanEmail);
        if (existingUser) {
          return NextResponse.json({
            success: false,
            error: "An account with this email already exists. Please sign in instead.",
            code: "auth/email-already-in-use"
          }, { status: 400 });
        }
      } catch (err: any) {
        if (err.code !== "auth/user-not-found") {
          console.warn("[Email OTP] Notice checking existing user:", err?.message);
        }
      }
    }

    const docRef = adminDb.collection("email_otps").doc(cleanEmail);
    // Correct CSPRNG range: 100000 to 1000000 generates 100000 through 999999 inclusive
    const challengeId = crypto.randomUUID();
    const otp = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = now + 10 * 60 * 1000; // 10 minutes expiry

    // Atomically check cooldown and reserve the OTP challenge in a Firestore transaction
    let rateLimitedWait = 0;
    await adminDb.runTransaction(async (transaction: any) => {
      const docSnap = await transaction.get(docRef);
      if (docSnap.exists) {
        const data = docSnap.data();
        // If already verified within the last 10 minutes, prevent unauthenticated reset
        if (data?.verified && now - (data?.verifiedAt || 0) < 10 * 60 * 1000) {
          rateLimitedWait = -1; // Flag active verification in progress
          return;
        }

        const timeSinceLast = now - (data?.createdAt || 0);
        if (timeSinceLast < 45000) {
          rateLimitedWait = Math.ceil((45000 - timeSinceLast) / 1000);
          return;
        }
      }
      transaction.set(docRef, {
        email: cleanEmail,
        otp,
        challengeId,
        createdAt: now,
        expiresAt,
        verified: false,
        attempts: 0,
      });
    });

    if (rateLimitedWait === -1) {
      return NextResponse.json({
        success: false,
        error: "This email has already been verified. Please complete your registration."
      }, { status: 400 });
    }

    if (rateLimitedWait > 0) {
      return NextResponse.json({
        success: false,
        error: `Please wait ${rateLimitedWait}s before requesting a new code.`
      }, { status: 429 });
    }

    // Dispatch email
    const emailResult = await sendOtpEmail({
      to: cleanEmail,
      otp,
      userName: fullName,
      expiryMinutes: 10,
    });

    if (!emailResult.success) {
      console.error("[Email OTP Send Error] SMTP dispatch failed:", emailResult.error);
      // Release only this specific reservation if it has not been replaced by a newer request
      try {
        await adminDb.runTransaction(async (transaction: any) => {
          const docSnap = await transaction.get(docRef);
          if (docSnap.exists && docSnap.data()?.challengeId === challengeId) {
            transaction.delete(docRef);
          }
        });
      } catch (cleanupErr) {
        console.warn("[Email OTP Send] Cleanup notice:", cleanupErr);
      }
      return NextResponse.json({
        success: false,
        error: emailResult.error || "Failed to dispatch email verification code. Please try again in a few moments."
      }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: "Verification code successfully dispatched to your email."
    });
  } catch (error: any) {
    console.error("[Email OTP Send Error]:", error);
    return NextResponse.json({
      success: false,
      error: error.message || "Internal server error dispatching verification code."
    }, { status: 500 });
  }
}
