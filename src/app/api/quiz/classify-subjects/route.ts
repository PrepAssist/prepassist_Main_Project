import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { payload } = await req.json();
    if (!payload || !Array.isArray(payload)) return NextResponse.json({ error: "Missing payload" }, { status: 400 });

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const response = await fetch(`${apiUrl}/quiz/classify-subjects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": req.headers.get("Authorization") || ""
      },
      body: JSON.stringify({ payload })
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Classify subjects API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
