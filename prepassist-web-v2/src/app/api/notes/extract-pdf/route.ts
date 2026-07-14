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

    const proxyData = new FormData();
    proxyData.append("pdf", file, file.name || "document.pdf");
    
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL }/api/extract/advanced/pdf`, {
        method: "POST",
        body: proxyData
    });
    
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || "Python Extractor PDF processing failed");
    }
    
    const data = await response.json();
    return NextResponse.json({ text: data.text });
      
  } catch (err: any) {
    console.error("Notes PDF Extraction Error:", err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
