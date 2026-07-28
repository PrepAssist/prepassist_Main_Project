import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { sentence } = await req.json();

    if (!sentence) {
      return NextResponse.json({ error: 'Sentence not provided.' }, { status: 400 });
    }

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const response = await fetch(`${apiUrl}/xray/query`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": req.headers.get("Authorization") || ""
      },
      body: JSON.stringify({ sentence })
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`XRay Query API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error('X-Ray API Error:', error);
    return NextResponse.json({ error: 'Internal X-Ray Engine Failure' }, { status: 500 });
  }
}
