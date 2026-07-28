import { NextResponse } from 'next/server';

export const maxDuration = 60; // Extend timeout for heavy AI/Scraping tasks

export async function POST(req: Request) {
  try {
    const { url, jobId, noteId } = await req.json();

    if (!url || !url.startsWith("http")) {
      return NextResponse.json({ error: "Invalid URL prefix." }, { status: 400 });
    }

    const authHeader = req.headers.get("Authorization") || "Bearer development";
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const response = await fetch(`${apiUrl}/api/extract/url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader.startsWith("Bearer ") ? authHeader : `Bearer ${authHeader}`
      },
      body: JSON.stringify({ url, jobId, noteId })
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Extract URL API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
