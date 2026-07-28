import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 300; 

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('pdf') as File | null;

    if (!file) {
      return NextResponse.json({ error: "Missing PDF file payload" }, { status: 400 });
    }

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const backendResponse = await fetch(`${apiUrl}/api/extract/advanced/pdf-split`, {
      method: "POST",
      body: formData,
    });

    if (!backendResponse.ok) {
        const errText = await backendResponse.text();
        throw new Error(`Extraction API failed: ${backendResponse.statusText} - ${errText}`);
    }

    const responseData = await backendResponse.json();
    return NextResponse.json(responseData);
      
  } catch (err: any) {
    console.error("Notes PDF Multi-Split Extraction Error:", err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
