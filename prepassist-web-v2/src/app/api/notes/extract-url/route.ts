import { NextResponse } from 'next/server';

export const maxDuration = 60; // Extend timeout for heavy AI/Scraping tasks

export async function POST(req: Request) {
  try {
    const { url, jobId, noteId } = await req.json();

    if (!url || !url.startsWith("http")) {
      return NextResponse.json({ error: "Invalid URL prefix." }, { status: 400 });
    }

    // Forward the extraction request directly to the unified FastAPI Backend
    const backendRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL }/api/extract/url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer allow-internal" 
      },
      body: JSON.stringify({ url, jobId, noteId })
    });

    if (!backendRes.ok) {
        const err = await backendRes.json().catch(() => ({}));
        throw new Error(err.detail || "FastAPI Extractor failed to process URL.");
    }

    const data = await backendRes.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("Extract URL Route Error:", error.message || error);
    
    // Pass through the exact error message from the backend if it exists
    const errorMsg = error.message && error.message !== "Failed to fetch" 
      ? error.message 
      : "Failed to extract website content. Ensure the URL is publicly accessible.";
      
    return NextResponse.json(
      { error: errorMsg },
      { status: 500 }
    );
  }
}
