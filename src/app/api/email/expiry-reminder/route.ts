import { NextResponse } from "next/server";
import { sendSubscriptionExpiryEmail, ExpiryReminderPayload } from "@/lib/email";
import { adminDb } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  try {
    const body: ExpiryReminderPayload & { userId?: string } = await req.json();

    if (!body.to) {
      return NextResponse.json({ error: "Recipient email is required" }, { status: 400 });
    }

    const expiryDateStr = body.expiryDate || new Date(Date.now() + (body.daysRemaining || 3) * 24 * 60 * 60 * 1000).toISOString();

    // Check deduplication in Firestore if userId is present
    if (body.userId && adminDb) {
      try {
        const userDocRef = adminDb.collection("users").doc(body.userId);
        const userDoc = await userDocRef.get();
        if (userDoc.exists) {
          const data = userDoc.data();
          // If already sent for this specific expiry date/cycle, skip duplicate dispatch
          if (data?.subscriptionExpiryReminderSentFor === expiryDateStr) {
            console.log(`[SMTP] Expiry reminder already sent for user ${body.userId} (cycle: ${expiryDateStr}). Skipping.`);
            return NextResponse.json({ success: true, skipped: true, message: "Reminder already sent for this cycle." });
          }
        }
      } catch (checkErr) {
        console.warn("[SMTP] Error checking user expiry reminder flag:", checkErr);
      }
    }

    const result = await sendSubscriptionExpiryEmail({
      to: body.to,
      userName: body.userName,
      planName: body.planName || "UPSC Pro Plan",
      daysRemaining: body.daysRemaining || 3,
      expiryDate: body.expiryDate,
      tier: body.tier || "pro",
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to dispatch expiry reminder" }, { status: 500 });
    }

    // Mark reminder as sent for this cycle
    if (body.userId && adminDb) {
      try {
        await adminDb.collection("users").doc(body.userId).set(
          { 
            subscriptionExpiryReminderSentFor: expiryDateStr,
            subscriptionExpiryReminderSentAt: new Date().toISOString()
          },
          { merge: true }
        );
      } catch (saveErr) {
        console.warn("[SMTP] Error saving expiry reminder flag:", saveErr);
      }
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (error: any) {
    console.error("API /api/email/expiry-reminder Error:", error);
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
