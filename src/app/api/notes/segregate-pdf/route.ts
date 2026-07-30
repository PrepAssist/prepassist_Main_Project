import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 300; 

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    const apiUrl = (
      process.env.EXTRACTOR_API_URL ||
      process.env.NEXT_PUBLIC_EXTRACTOR_API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://127.0.0.1:8000"
    ).replace(/\/+$/, '');

    let backendResponse: Response;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      backendResponse = await fetch(`${apiUrl}/api/extract/advanced/segregate-pdf`, {
        method: 'POST',
        body: formData,
      });
    } else {
      let body: any = {};
      try {
        body = await req.json();
      } catch (e) {
        body = {};
      }
      backendResponse = await fetch(`${apiUrl}/api/extract/advanced/segregate-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    }

    const responseData = await backendResponse.json();

    if (!backendResponse.ok) {
      return NextResponse.json({ error: responseData.detail || responseData.error || backendResponse.statusText }, { status: backendResponse.status });
    }

    return NextResponse.json(responseData);

  } catch (err: any) {
    console.error("[Segregate PDF Route Error]:", err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
