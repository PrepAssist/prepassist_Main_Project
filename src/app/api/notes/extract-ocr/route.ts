import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { base64Image, jobId, noteId } = await req.json();

    if (!base64Image) {
      return NextResponse.json({ error: "No image payload explicitly provided." }, { status: 400 });
    }

    // Proxy the base64 payload completely to the Python Extractor API
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL }/api/extract/advanced/ocr`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ base64Image, jobId, noteId })
    });

    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Python Extractor OCR Failed");
    }

    const data = await response.json();
    return NextResponse.json({ text: data.text });

  } catch (error: any) {
    console.error("Camera Snippet AI Extraction Failed:", error);
    return NextResponse.json({ error: error.message || "Failed to parse handwriting natively." }, { status: 500 });
  }
}
