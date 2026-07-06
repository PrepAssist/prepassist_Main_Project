import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 300; 

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const subject = formData.get('subject') as string | null;

    if (!file) {
      return NextResponse.json({ error: 'File not provided.' }, { status: 400 });
    }

    // Forward the request to the Python API Workflow Architecture
    const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ;
    
    // Extract the authorization header to pass the Firebase token downstream
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');

    const arrayBuffer = await file.arrayBuffer();
    const blob = new Blob([arrayBuffer], { type: file.type });
    const pythonFormData = new FormData();
    pythonFormData.append("file", blob, file.name);
    if (subject) {
      pythonFormData.append("subject", subject);
    }

    const response = await fetch(`${API_BASE_URL}/xray/process-file`, {
        method: "POST",
        headers: {
            "Authorization": authHeader || ""
        },
        body: pythonFormData,
        cache: "no-store"
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("Python X-Ray File API Failed:", errorData);
        return NextResponse.json(
            { error: errorData.detail || 'Python X-Ray Engine Failure' }, 
            { status: response.status }
        );
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error('X-Ray File API Error:', error); require('fs').writeFileSync('/Users/praneeth/Desktop/prepassist/Website/proxy_error.txt', error.stack || error.toString());
    return NextResponse.json({ error: 'Internal X-Ray Engine Proxy Failure' }, { status: 500 });
  }
}
