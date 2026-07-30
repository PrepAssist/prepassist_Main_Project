import { NextResponse } from 'next/server';
import { getExtractorApiUrl } from '@/lib/extractor-url';

export const maxDuration = 120; 

export async function POST(req: Request) {
  try {
    const body = await req.json();

    if (!body.imageBase64 && !body.answerText) {
      return NextResponse.json({ error: "No answer provided" }, { status: 400 });
    }

    const authHeader = req.headers.get("Authorization") || "Bearer development";
    const apiUrl = getExtractorApiUrl();
    
    const response = await fetch(`${apiUrl}/api/evaluate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader.startsWith("Bearer ") ? authHeader : `Bearer ${authHeader}`
      },
      body: JSON.stringify(body)
    });

    const responseData = await response.json();

    if (!response.ok) {
        return NextResponse.json(
          { error: responseData.detail || responseData.error || response.statusText },
          { status: response.status }
        );
    }

    return NextResponse.json(responseData);

  } catch (error: any) {
    console.error("Evaluation Route Error:", error);
    return NextResponse.json({ error: error.message || "Failed to evaluate the answer accurately." }, { status: 500 });
  }
}
