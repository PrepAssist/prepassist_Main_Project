import { NextResponse } from 'next/server';
import { getExtractorApiUrl } from '@/lib/extractor-url';

export const runtime = 'nodejs';
export const maxDuration = 300; 

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    const apiUrl = getExtractorApiUrl();

    let backendResponse: Response;

    const authHeader = req.headers.get("Authorization");
    const headers: Record<string, string> = {};
    if (authHeader) headers["Authorization"] = authHeader;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      backendResponse = await fetch(`${apiUrl}/api/extract/advanced/segregate-pdf`, {
        method: 'POST',
        headers,
        body: formData,
      });
    } else {
      let body: any = {};
      try {
        body = await req.json();
      } catch (e) {
        body = {};
      }
      const jsonHeaders = { 'Content-Type': 'application/json', ...headers };
      backendResponse = await fetch(`${apiUrl}/api/extract/advanced/segregate-pdf`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(body),
      });
    }

    const responseData = await backendResponse.json();

    if (!backendResponse.ok) {
      return NextResponse.json(
        { error: responseData.detail || responseData.error || backendResponse.statusText },
        { status: backendResponse.status }
      );
    }

    return NextResponse.json(responseData);

  } catch (err: any) {
    console.error("[Segregate PDF Route Error]:", err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
