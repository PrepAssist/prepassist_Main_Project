import { NextResponse } from "next/server";
import { sendCreditsDepletedEmail, CreditsDepletedPayload } from "@/lib/email";
import { adminDb } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  try {
    const body: CreditsDepletedPayload & { userId?: string } = await req.json();

    if (!body.to) {
      return NextResponse.json({ error: "Recipient email is required" }, { status: 400 });
    }

    // Check deduplication in Firestore if userId is present
    if (body.userId && adminDb) {
      try {
        const userDocRef = adminDb.collection("users").doc(body.userId);
        const userDoc = await userDocRef.get();
        if (userDoc.exists && userDoc.data()?.zeroCreditsEmailSent) {
          console.log(`[SMTP] Zero-credits email already sent to user ${body.userId}. Skipping duplicate.`);
          return NextResponse.json({ success: true, skipped: true, message: "Zero-credits alert already sent previously." });
        }
      } catch (checkErr) {
        console.warn("[SMTP] Error checking zeroCreditsEmailSent flag:", checkErr);
      }
    }

    const result = await sendCreditsDepletedEmail({
      to: body.to,
      userName: body.userName,
      lastFeatureUsed: body.lastFeatureUsed,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to dispatch credits depleted email" }, { status: 500 });
    }

    // Mark zeroCreditsEmailSent: true in user doc
    if (body.userId && adminDb) {
      try {
        await adminDb.collection("users").doc(body.userId).set(
          { 
            zeroCreditsEmailSent: true,
            zeroCreditsEmailSentAt: new Date().toISOString()
          },
          { merge: true }
        );
      } catch (saveErr) {
        console.warn("[SMTP] Error saving zeroCreditsEmailSent flag:", saveErr);
      }
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (error: any) {
    console.error("API /api/email/credits-depleted Error:", error);
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
