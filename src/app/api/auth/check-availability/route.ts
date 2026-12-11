import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

function formatPhoneE164(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("+")) {
    return trimmed.replace(/[^\d+]/g, "");
  }
  let digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  return `+${digits}`;
}

export async function POST(req: NextRequest) {
  try {
    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }

    const { email, phone } = body || {};

    if (!adminAuth || !adminDb) {
      return NextResponse.json({ success: false, error: "Auth service unavailable" }, { status: 503 });
    }

    // 1. Check Email
    if (email && typeof email === "string") {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail.includes("@") && cleanEmail.includes(".")) {
        let emailExistsInAuth = false;
        try {
          const authUser = await adminAuth.getUserByEmail(cleanEmail);
          if (authUser) emailExistsInAuth = true;
        } catch (err: any) {
          if (err.code !== "auth/user-not-found") {
            console.warn("[Check Availability] Email auth lookup warning:", err?.message);
          }
        }

        let emailExistsInDb = false;
        if (!emailExistsInAuth) {
          try {
            const dbSnap = await adminDb.collection("users").where("email", "==", cleanEmail).limit(1).get();
            if (!dbSnap.empty) emailExistsInDb = true;
          } catch (dbErr) {
            console.warn("[Check Availability] Email DB lookup warning:", dbErr);
          }
        }

        if (emailExistsInAuth || emailExistsInDb) {
          return NextResponse.json({
            available: false,
            field: "email",
            error: "An account is already connected with this email address. Please sign in instead."
          });
        }
      }
    }

    // 2. Check Phone Number
    if (phone && typeof phone === "string") {
      const rawDigits = phone.replace(/\D/g, "");
      if (rawDigits.length >= 10) {
        const formattedPhone = formatPhoneE164(phone);
        let phoneExistsInAuth = false;

        try {
          const authUser = await adminAuth.getUserByPhoneNumber(formattedPhone);
          if (authUser) phoneExistsInAuth = true;
        } catch (err: any) {
          if (err.code !== "auth/user-not-found") {
            console.warn("[Check Availability] Phone auth lookup warning:", err?.message);
          }
        }

        let phoneExistsInDb = false;
        if (!phoneExistsInAuth) {
          try {
            const tenDigits = formattedPhone.replace(/\D/g, "").slice(-10);
            const [e164Snap, tenSnap] = await Promise.all([
              adminDb.collection("phone_registry").doc(formattedPhone).get(),
              tenDigits ? adminDb.collection("phone_registry").doc(tenDigits).get() : Promise.resolve(null),
            ]);
            if (e164Snap.exists || tenSnap?.exists) {
              phoneExistsInDb = true;
            } else {
              const formatsToCheck = [formattedPhone, rawDigits];
              if (rawDigits.length === 10) {
                formatsToCheck.push(`+91${rawDigits}`, `91${rawDigits}`);
              }
              const dbSnap = await adminDb.collection("users").where("phoneNumber", "in", formatsToCheck.slice(0, 10)).limit(1).get();
              if (!dbSnap.empty) phoneExistsInDb = true;
            }
          } catch (dbErr) {
            console.warn("[Check Availability] Phone DB lookup warning:", dbErr);
          }
        }

        if (phoneExistsInAuth || phoneExistsInDb) {
          return NextResponse.json({
            available: false,
            field: "phone",
            error: "An account is already connected with this mobile number. Please sign in instead."
          });
        }
      }
    }

    return NextResponse.json({
      available: true,
      message: "Identifiers are available for registration."
    });
  } catch (error: any) {
    console.error("[Check Availability Error]:", error);
    return NextResponse.json({
      available: false,
      error: error?.message || "Unable to verify availability."
    }, { status: 500 });
  }
}
