import { NextRequest, NextResponse } from "next/server";
import { getExtractorApiUrl } from "@/lib/extractor-url";

export const maxDuration = 900; // Allow 15 minutes max processing time for massive PDFs

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const authHeader = req.headers.get("authorization") || "Bearer dev-bypass-token";
    
    // Forward to FastAPI Extractor service
    const baseUrl = getExtractorApiUrl();
    const extractorUrl = `${baseUrl}/xray/process-file`;
    
    // Create an abort controller with a 15-minute timeout (900000 ms)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 900000);
    
    const response = await fetch(extractorUrl, {
      method: "POST",
      headers: {
        "Authorization": authHeader,
      },
      body: formData,
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json({ error: errorText || "Extractor API Processing Error" }, { status: response.status });
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("X-Ray Process File Proxy Error:", error);
    return NextResponse.json({ error: error.message || "Proxy connection failure" }, { status: 500 });
  }
}
