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

    // (a) uid comes from the verified token
    const decoded = await adminAuth.verifyIdToken(idToken).catch(() => null);
    if (!decoded?.uid) {
      return NextResponse.json({ success: false, error: "Invalid session token." }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    // (d) call must explicitly come from the Sign-In flow, never Create account
    const flow = typeof body?.flow === "string" ? body.flow : "";

    const tempUser = await adminAuth.getUser(decoded.uid);
    const e164 = normalizePhoneE164(tempUser.phoneNumber || decoded.phone_number || "");
    const tenDigits = e164.replace(/\D/g, "").slice(-10);

    let methodLabel = "Email, Google, or Apple";
    let ownerFound = false;

    if (tenDigits.length === 10) {
      const formats = [e164, tenDigits, `91${tenDigits}`];
      const [e164Reg, tenReg, usersSnap] = await Promise.all([
        adminDb.collection("phone_registry").doc(e164).get(),
        adminDb.collection("phone_registry").doc(tenDigits).get(),
        adminDb.collection("users").where("phoneNumber", "in", formats).limit(1).get(),
      ]);

      const ownerUid: string | undefined =
        (e164Reg.exists ? e164Reg.data()?.uid : undefined) ||
        (tenReg.exists ? tenReg.data()?.uid : undefined) ||
        (!usersSnap.empty ? usersSnap.docs[0].id : undefined);

      let ownerData: any = !usersSnap.empty ? usersSnap.docs[0].data() : null;
      if (!ownerData && ownerUid) {
        const ownerSnap = await adminDb.collection("users").doc(ownerUid).get();
        ownerData = ownerSnap.exists ? ownerSnap.data() : null;
      }

      if (ownerUid && ownerUid !== decoded.uid) {
        ownerFound = true;
      }

      const prov = String(ownerData?.authProvider || ownerData?.provider || "").toLowerCase();
      if (prov.includes("google")) methodLabel = "Google";
      else if (prov.includes("apple")) methodLabel = "Apple";
      else if (prov.includes("password") || prov.includes("email")) methodLabel = "Email";
    }

    // (b) phone provider only and no users/{uid} doc, (c) another account owns the number, (d) flow === "signin"
    const isPhoneOnly =
      tempUser.providerData.length === 1 && tempUser.providerData[0].providerId === "phone";
    const tempDoc = await adminDb.collection("users").doc(decoded.uid).get();
    let deletedTempUser = false;
    if (flow === "signin" && ownerFound && isPhoneOnly && !tempDoc.exists) {
      await adminAuth.deleteUser(decoded.uid);
      deletedTempUser = true;
    }

    return NextResponse.json({ success: true, methodLabel, ownerFound, deletedTempUser });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Lookup failed." }, { status: 500 });
  }
}
