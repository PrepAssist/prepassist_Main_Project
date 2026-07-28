import { NextResponse } from 'next/server';

export const maxDuration = 60; // Extend timeout for evaluation

export async function POST(req: Request) {
  try {
    const body = await req.json();

    if (!body.imageBase64 && !body.answerText) {
      return NextResponse.json({ error: "No answer provided" }, { status: 400 });
    }

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const response = await fetch(`${apiUrl}/evaluate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": req.headers.get("Authorization") || ""
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Evaluate API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("Evaluation Error:", error);
    return NextResponse.json({ error: "Failed to evaluate the answer accurately." }, { status: 500 });
  }
}
