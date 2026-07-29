import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60; // 1 minute timeout is plenty for listing fetch

export async function POST(req: Request) {
  try {
    const { date } = await req.json();

    if (!date) {
      return NextResponse.json({ error: "Missing target date string (YYYY-MM-DD)" }, { status: 400 });
    }

    const authHeader = req.headers.get("Authorization") || "Bearer development";
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const response = await fetch(`${apiUrl}/admin/pib/fetch-list`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader.startsWith("Bearer ") ? authHeader : `Bearer ${authHeader}`
      },
      body: JSON.stringify({ date })
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`PIB fetch-list API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("PIB Fetch List Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
