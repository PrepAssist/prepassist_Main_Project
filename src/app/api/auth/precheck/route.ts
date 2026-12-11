import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    if (!adminAuth || !adminDb) {
      return NextResponse.json({ success: false, error: "Auth service unavailable" }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    const cleanEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ success: false, error: "Valid email is required." }, { status: 400 });
    }

    const rawIp =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ||
      "untrusted_client_origin";
    const ipKey = "precheck_" + crypto.createHash("sha256").update(rawIp).digest("hex").slice(0, 24);
    const emailKey = "precheck_email_" + crypto.createHash("sha256").update(cleanEmail).digest("hex").slice(0, 24);
    const ipRef = adminDb.collection("ip_rate_limits").doc(ipKey);
    const emailRef = adminDb.collection("ip_rate_limits").doc(emailKey);
    const now = Date.now();
    let limited = false;

    await adminDb.runTransaction(async (tx: any) => {
      const [snap, emailSnap] = await Promise.all([tx.get(ipRef), tx.get(emailRef)]);
      if (snap.exists && now - (snap.data()?.windowStart || 0) < 60000) {
        if ((snap.data()?.count || 0) >= 20) {
          limited = true;
          return;
        }
        tx.update(ipRef, { count: (snap.data()?.count || 0) + 1 });
      } else {
        tx.set(ipRef, { windowStart: now, count: 1 });
      }
      if (emailSnap.exists && now - (emailSnap.data()?.windowStart || 0) < 60000) {
        if ((emailSnap.data()?.count || 0) >= 5) {
          limited = true;
          return;
        }
        tx.update(emailRef, { count: (emailSnap.data()?.count || 0) + 1 });
      } else {
        tx.set(emailRef, { windowStart: now, count: 1 });
      }
    });

    if (limited) {
      return NextResponse.json({ success: false, error: "Too many requests. Please wait a minute." }, { status: 429 });
    }

    try {
      const userRecord = await adminAuth.getUserByEmail(cleanEmail);
      const providers = userRecord.providerData.map((p: any) => p.providerId);
      return NextResponse.json({
        success: true,
        exists: true,
        disabled: userRecord.disabled,
        providers,
      });
    } catch (err: any) {
      if (err?.code === "auth/user-not-found") {
        return NextResponse.json({ success: true, exists: false, providers: [] });
      }
      throw err;
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Precheck failed." }, { status: 500 });
  }
}
