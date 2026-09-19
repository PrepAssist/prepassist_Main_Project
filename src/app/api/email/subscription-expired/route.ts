import { NextResponse } from "next/server";
import { sendSubscriptionExpiredEmail, SubscriptionExpiredPayload } from "@/lib/email";
import { adminDb } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  try {
    const body: SubscriptionExpiredPayload & { userId?: string } = await req.json();

    if (!body.to) {
      return NextResponse.json({ error: "Recipient email is required" }, { status: 400 });
    }

    const expiryDateStr = body.expiredDate || new Date().toISOString();

    // Deduplication check in Firestore
    if (body.userId && adminDb) {
      try {
        const userDocRef = adminDb.collection("users").doc(body.userId);
        const userDoc = await userDocRef.get();
        if (userDoc.exists) {
          const data = userDoc.data();
          if (data?.subscriptionExpiredEmailSentFor === expiryDateStr) {
            console.log(`[SMTP] Subscription expired email already sent to user ${body.userId} for cycle ${expiryDateStr}. Skipping duplicate.`);
            return NextResponse.json({ success: true, skipped: true, message: "Expired notice already sent." });
          }
        }
      } catch (checkErr) {
        console.warn("[SMTP] Error checking subscriptionExpiredEmailSentFor flag:", checkErr);
      }
    }

    const result = await sendSubscriptionExpiredEmail({
      to: body.to,
      userName: body.userName,
      planName: body.planName || "UPSC Pro Plan",
      expiredDate: body.expiredDate,
      tier: body.tier || "pro",
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to dispatch subscription expired email" }, { status: 500 });
    }

    // Mark subscriptionExpiredEmailSentFor flag & revert tier to free if necessary
    if (body.userId && adminDb) {
      try {
        await adminDb.collection("users").doc(body.userId).set(
          { 
            tier: "free",
            subscriptionExpiredEmailSentFor: expiryDateStr,
            subscriptionExpiredEmailSentAt: new Date().toISOString()
          },
          { merge: true }
        );
      } catch (saveErr) {
        console.warn("[SMTP] Error updating user expired status:", saveErr);
      }
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (error: any) {
    console.error("API /api/email/subscription-expired Error:", error);
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
