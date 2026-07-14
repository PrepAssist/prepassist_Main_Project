import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const { sentence } = await req.json();

    if (!sentence) {
      return NextResponse.json({ error: 'Sentence not provided.' }, { status: 400 });
    }

    // Forward the request to the new Python API Workflow Architecture
    const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ;
    
    // Extract the authorization header to pass the Firebase token downstream
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');

    const response = await fetch(`${API_BASE_URL}/xray/query`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": authHeader || ""
        },
        body: JSON.stringify({ sentence }),
        cache: "no-store"
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("Python X-Ray API Failed:", errorData);
        return NextResponse.json(
            { error: errorData.detail || 'Python X-Ray Engine Failure' }, 
            { status: response.status }
        );
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error('X-Ray API Error:', error);
    return NextResponse.json({ error: 'Internal X-Ray Engine Proxy Failure' }, { status: 500 });
  }
}
