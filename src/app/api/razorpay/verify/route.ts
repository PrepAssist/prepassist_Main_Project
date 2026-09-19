import { NextResponse } from "next/server";
import { sendSubscriptionReceipt } from "@/lib/email";
import { adminDb } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { paymentId, userEmail, userName, planName, amount } = body;

    if (!paymentId) {
      return NextResponse.json({ error: "Missing paymentId" }, { status: 400 });
    }

    const response = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
      method: "GET",
      headers: {
        "Authorization": "Basic cnpwX2xpdmVfVDUwc0NDY3VJR01vQWI6UHRVa2d6QWtwNVdmZnZpRklPNDdneDNi"
      }
    });

    const data = await response.json();
    
    if (!response.ok) {
      return NextResponse.json({ error: data.error?.description || "Failed to verify payment" }, { status: response.status });
    }

    // A successful payment will have status "captured"
    if (data.status === "captured") {
      const recipient = userEmail || data.email;
      if (recipient) {
        sendSubscriptionReceipt({
          to: recipient,
          userName: userName || data.notes?.user_name || "",
          planName: planName || data.notes?.plan_name || "Subscription Upgrade",
          amount: amount || (data.amount ? data.amount / 100 : "Paid"),
          paymentId: data.id,
          orderId: data.order_id,
        }).catch((err) => console.error("[SMTP] Error sending receipt on verification:", err));
      }

      // Reset zero-credits alert flag upon payment verification
      const uId = body.userId || data.notes?.userId || data.notes?.user_id;
      if (uId && adminDb) {
        adminDb.collection("users").doc(uId).set(
          { zeroCreditsEmailSent: false },
          { merge: true }
        ).catch((err: any) => console.warn("[Razorpay] Reset zeroCreditsEmailSent flag notice:", err));
      }

      return NextResponse.json({ verified: true, data });
    } else {
      return NextResponse.json({ verified: false, status: data.status }, { status: 400 });
    }
  } catch (error: any) {
    console.error("Razorpay Verification API Error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

