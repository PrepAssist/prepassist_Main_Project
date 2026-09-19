import { NextResponse } from "next/server";
import { sendWelcomeEmail, WelcomePayload } from "@/lib/email";
import { adminDb } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  try {
    const body: WelcomePayload & { userId?: string } = await req.json();

    if (!body.to) {
      return NextResponse.json({ error: "Recipient email is required" }, { status: 400 });
    }

    // If userId is provided, check whether welcome email was already dispatched
    if (body.userId && adminDb) {
      try {
        const userDocRef = adminDb.collection("users").doc(body.userId);
        const userDoc = await userDocRef.get();
        if (userDoc.exists && userDoc.data()?.welcomeEmailSent) {
          console.log(`[SMTP] Welcome email already sent previously to user ${body.userId}. Skipping.`);
          return NextResponse.json({ success: true, skipped: true, message: "Welcome email already sent previously." });
        }
      } catch (checkErr) {
        console.warn("[SMTP] Error checking user welcomeEmailSent flag, proceeding safely:", checkErr);
      }
    }

    const result = await sendWelcomeEmail({
      to: body.to,
      userName: body.userName,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to dispatch welcome email" }, { status: 500 });
    }

    // Mark welcomeEmailSent: true in user doc
    if (body.userId && adminDb) {
      try {
        await adminDb.collection("users").doc(body.userId).set(
          { welcomeEmailSent: true },
          { merge: true }
        );
      } catch (saveErr) {
        console.warn("[SMTP] Error saving welcomeEmailSent flag:", saveErr);
      }
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (error: any) {
    console.error("API /api/email/welcome Error:", error);
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
