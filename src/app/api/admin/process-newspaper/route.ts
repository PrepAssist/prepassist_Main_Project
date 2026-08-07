import { NextResponse } from 'next/server';
import { getExtractorApiUrl } from '@/lib/extractor-url';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const ROUTE_VERSION = 'v5-timeout-fix';

export async function GET() {
  return NextResponse.json({
    version: ROUTE_VERSION,
    status: 'ok',
    extractorUrl: getExtractorApiUrl(),
  });
}

export async function POST(req: Request) {
  try {
    const reqBody = await req.json();
    const fileUrl = reqBody.fileUrl;
    const newspaperType = reqBody.provider || 'Daily Newspaper';

    if (!fileUrl) {
      return NextResponse.json({ error: 'Missing PDF fileUrl or provider type' }, { status: 400 });
    }

    const apiUrl = getExtractorApiUrl();
    const targetUrl = `${apiUrl}/api/extract/advanced/newspaper`;
    console.log(`[process-newspaper] Calling: ${targetUrl}`);
    console.log(`[process-newspaper] fileUrl: ${fileUrl.substring(0, 80)}...`);

    // Use AbortController with 280s timeout (safely under the 300s maxDuration)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      console.error('[process-newspaper] Aborting fetch after 280s timeout');
      controller.abort();
    }, 280_000);

    let backendResponse: Response;
    try {
      backendResponse = await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileUrl, provider: newspaperType }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    console.log(`[process-newspaper] Response status: ${backendResponse.status}`);

    if (!backendResponse.ok) {
      const errText = await backendResponse.text();
      console.error(`[process-newspaper] Backend error ${backendResponse.status}: ${errText.substring(0, 300)}`);
      let detail = errText;
      try { detail = JSON.parse(errText)?.detail || errText; } catch {}
      return NextResponse.json({ error: detail, _version: ROUTE_VERSION }, { status: backendResponse.status });
    }

    const responseData = await backendResponse.json();
    const results = responseData.results || [];
    console.log(`[process-newspaper] Success: ${results.length} articles extracted`);

    return NextResponse.json({
      success: true,
      provider: newspaperType,
      results,
      count: results.length,
      _version: ROUTE_VERSION,
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    console.error(`[process-newspaper] ${isTimeout ? 'TIMEOUT' : 'ERROR'}:`, err?.message);
    return NextResponse.json(
      {
        error: isTimeout
          ? 'Extraction timed out after 280s. The PDF may be too large. Try a smaller file.'
          : 'Extraction failed: ' + (err.message || String(err)),
        _version: ROUTE_VERSION,
      },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
