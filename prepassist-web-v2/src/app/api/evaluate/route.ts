import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const payload = await req.json();

    if (!payload.imageBase64 && !payload.answerText) {
      return NextResponse.json({ error: "No answer provided" }, { status: 400 });
    }

    const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ;
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');

    const response = await fetch(`${API_BASE_URL}/api/evaluate`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": authHeader || ""
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("Python Evaluate API Failed:", errorData);
        return NextResponse.json(
            { error: errorData.detail || 'Python Evaluation Engine Failure' }, 
            { status: response.status }
        );
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error('Evaluate API Error:', error);
    return NextResponse.json({ error: 'Internal Evaluate Proxy Failure' }, { status: 500 });
  }
}
