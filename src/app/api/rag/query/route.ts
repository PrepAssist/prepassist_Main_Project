import { NextResponse } from 'next/server';
import { getExtractorApiUrl } from '@/lib/extractor-url';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const { query, subject, top_k } = await req.json();

    if (!query) {
      return NextResponse.json({ error: "Missing query parameter." }, { status: 400 });
    }

    const authHeader = req.headers.get("Authorization");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (authHeader) headers["Authorization"] = authHeader;

    const apiUrl = getExtractorApiUrl();
    const backendResponse = await fetch(`${apiUrl}/api/rag/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, subject, top_k: top_k || 5 })
    });

    if (!backendResponse.ok) {
      const errorText = await backendResponse.text();
      return NextResponse.json({ error: `Extractor LangChain RAG failed: ${errorText}` }, { status: backendResponse.status });
    }

    const data = await backendResponse.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("Website RAG Proxy Error:", error);
    return NextResponse.json({ error: error.message || "Failed to query LangChain RAG engine." }, { status: 500 });
  }
}
