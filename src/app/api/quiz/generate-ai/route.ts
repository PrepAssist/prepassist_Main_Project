import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const payload = await req.json();

    if (!payload.topic || !payload.difficulty) {
      return NextResponse.json({ error: "Missing topic or difficulty." }, { status: 400 });
    }

    const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ;
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');

    const response = await fetch(`${API_BASE_URL}/quiz/generate-ai`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": authHeader || ""
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("Python Generate AI API Failed:", errorData);
        return NextResponse.json(
            { error: errorData.detail || 'Python Generation Engine Failure' }, 
            { status: response.status }
        );
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (err: any) {
    console.error("AI Generation Crash:", err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
