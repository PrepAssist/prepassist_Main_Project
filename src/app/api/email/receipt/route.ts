import { NextResponse } from "next/server";
import { sendSubscriptionReceipt, ReceiptPayload } from "@/lib/email";

export async function POST(req: Request) {
  try {
    const body: ReceiptPayload = await req.json();

    if (!body.to) {
      return NextResponse.json({ error: "Recipient email is required" }, { status: 400 });
    }

    if (!body.planName || body.amount === undefined) {
      return NextResponse.json({ error: "planName and amount are required" }, { status: 400 });
    }

    const result = await sendSubscriptionReceipt(body);

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to dispatch email" }, { status: 500 });
    }

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (error: any) {
    console.error("API /api/email/receipt Error:", error);
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
