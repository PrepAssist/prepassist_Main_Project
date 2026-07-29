import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 300; // Allow 5 minutes total run time

export async function POST(req: Request) {
  try {
    const { date, releases } = await req.json();

    if (!date || !releases || !Array.isArray(releases) || releases.length === 0) {
      return NextResponse.json({ error: "Missing date or releases array" }, { status: 400 });
    }

    const authHeader = req.headers.get("Authorization") || "Bearer development";
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const response = await fetch(`${apiUrl}/admin/pib/process`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader.startsWith("Bearer ") ? authHeader : `Bearer ${authHeader}`
      },
      body: JSON.stringify({ date, releases })
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`PIB process API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("PIB Process Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
