import { getExtractorApiUrl } from '@/lib/extractor-url';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function getBackendUrl() {
  // Prioritize EXTRACTOR_API_URL (which defaults to local 127.0.0.1:8000 in .env.local) for server-side proxy
  let base = (process.env.EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_EXTRACTOR_API_URL || process.env.NEXT_PUBLIC_API_URL || "").trim();
  if (!base) {
    base = "https://prepassist-extractor-848376794933.asia-south1.run.app";
  }
  return base.replace(/\/+$/, "");
}

export async function GET(req: Request) {
  return NextResponse.json({
    status: 'ok',
    message: 'PIB processing has been migrated to the FastAPI Extractor.',
    hint: 'This GET probe is deprecated.'
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const authHeader = req.headers.get('Authorization') || '';

    const backendRes = await fetch(`${getBackendUrl()}/admin/pib/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify(body)
    });

    if (!backendRes.ok) {
      const errorText = await backendRes.text();
      let errorJson;
      try { errorJson = JSON.parse(errorText); } catch (e) { }
      const errorMsg = errorJson?.detail || errorJson?.error || errorText || "Unknown Backend Error";
      return NextResponse.json({ error: errorMsg }, { status: backendRes.status });
    }

    const data = await backendRes.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('PIB Process Proxy Error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
