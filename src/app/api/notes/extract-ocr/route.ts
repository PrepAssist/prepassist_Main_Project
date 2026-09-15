import { getExtractorApiUrl } from '@/lib/extractor-url';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { base64Image, jobId, noteId } = await req.json();

    if (!base64Image) {
      return NextResponse.json({ error: "No image payload explicitly provided." }, { status: 400 });
    }

    const authHeader = req.headers.get("Authorization");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (authHeader) headers["Authorization"] = authHeader;

    const apiUrl = (process.env.EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_API_URL || "https://prepassist-extractor-848376794933.asia-south1.run.app").replace(/\/+$/, '');
    const backendResponse = await fetch(`${apiUrl}/api/extract/advanced/ocr`, {
      method: "POST",
      headers,
      body: JSON.stringify({ base64Image, jobId, noteId })
    });

    if (!backendResponse.ok) {
      const errText = await backendResponse.text();
      throw new Error(`OCR API failed: ${backendResponse.statusText} - ${errText}`);
    }

    const responseData = await backendResponse.json();
    return NextResponse.json(responseData);

  } catch (error: any) {
    console.error("Camera Snippet AI Extraction Failed:", error);
    return NextResponse.json({ error: error.message || "Failed to parse handwriting natively." }, { status: 500 });
  }
}
