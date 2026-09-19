import { NextResponse } from "next/server";
import { sendAccountUpdateEmail, AccountUpdatePayload } from "@/lib/email";
import { adminDb } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  try {
    const body: AccountUpdatePayload & { userId?: string } = await req.json();

    if (!body.to) {
      return NextResponse.json({ error: "Recipient email is required" }, { status: 400 });
    }

    // Check if at least one meaningful update was provided
    if (!body.tierChange && !body.creditsChange && !body.cloudVaultChange && !body.roleChange) {
      return NextResponse.json({ success: true, skipped: true, message: "No meaningful changes detected to notify." });
    }

    const result = await sendAccountUpdateEmail(body);

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to dispatch account update email" }, { status: 500 });
    }

    // Optional: Log admin notification action in Firestore if userId is present
    if (body.userId && adminDb) {
      try {
        await adminDb.collection("users").doc(body.userId).collection("account_notifications").add({
          type: "admin_account_update",
          payload: {
            tierChange: body.tierChange || null,
            creditsChange: body.creditsChange || null,
            cloudVaultChange: body.cloudVaultChange || null,
            roleChange: body.roleChange || null,
          },
          messageId: result.messageId || null,
          sentAt: new Date().toISOString(),
        });
      } catch (logErr) {
        console.warn("[SMTP] Error logging account notification to Firestore:", logErr);
      }
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (error: any) {
    console.error("API /api/email/account-update Error:", error);
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
