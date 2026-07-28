import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { base64Image } = await req.json();

    if (!base64Image) {
      return NextResponse.json({ error: "No image payload explicitly provided." }, { status: 400 });
    }

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const backendResponse = await fetch(`${apiUrl}/api/extract/advanced/ocr`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ base64Image })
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
