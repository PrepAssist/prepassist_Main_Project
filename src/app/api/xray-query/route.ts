import { NextResponse } from "next/server";
import { getExtractorApiUrl } from "@/lib/extractor-url";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { sentence, subject, local_context, section_heading } = body;

    if (!sentence) {
      return NextResponse.json({ error: "Sentence not provided." }, { status: 400 });
    }

    const apiUrl = getExtractorApiUrl();
    const authHeader = req.headers.get("Authorization") || req.headers.get("authorization") || "Bearer dev-bypass-token";
    const response = await fetch(`${apiUrl}/xray/query`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader
      },
      body: JSON.stringify({ 
        sentence,
        subject: subject || null,
        local_context: local_context || null,
        section_heading: section_heading || null
      })
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`XRay Query API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("X-Ray API Error:", error);
    return NextResponse.json({ error: error.message || "Internal X-Ray Engine Failure" }, { status: 500 });
  }
}
