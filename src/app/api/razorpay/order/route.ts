import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { amount, currency, receipt } = await req.json();

    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Basic cnpwX2xpdmVfVDUwc0NDY3VJR01vQWI6UHRVa2d6QWtwNVdmZnZpRklPNDdneDNi"
      },
      body: JSON.stringify({ amount, currency, receipt }),
    });

    const data = await response.json();
    
    if (!response.ok) {
      return NextResponse.json({ error: data.error?.description || "Failed to create order" }, { status: response.status });
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error("Razorpay Order API Error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
