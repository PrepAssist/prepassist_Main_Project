import { NextResponse } from 'next/server';
import { getExtractorApiUrl } from '@/lib/extractor-url';

export const runtime = 'nodejs';
export const maxDuration = 900; // Allow 15 minutes for massive PDFs

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('pdf') as File | null;

    if (!file) {
      return NextResponse.json({ error: "Missing PDF file payload" }, { status: 400 });
    }

    const authHeader = req.headers.get("Authorization");
    const headers: Record<string, string> = {};
    if (authHeader) headers["Authorization"] = authHeader;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 900_000); // 15 min timeout

    const apiUrl = getExtractorApiUrl();
    const backendResponse = await fetch(`${apiUrl}/api/extract/advanced/pdf-split`, {
      method: "POST",
      headers,
      body: formData,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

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
