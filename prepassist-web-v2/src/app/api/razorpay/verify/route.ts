import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { paymentId } = await req.json();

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
        return NextResponse.json({ verified: true, data });
    } else {
        return NextResponse.json({ verified: false, status: data.status }, { status: 400 });
    }
  } catch (error: any) {
    console.error("Razorpay Verification API Error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
