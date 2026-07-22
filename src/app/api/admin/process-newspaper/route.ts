import { NextResponse } from 'next/server';
import { getApiUrl } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 300; // Allows up to 5 minutes for massive payload inference

export async function POST(req: Request) {
  try {
    const reqBody = await req.json();
    const fileUrl = reqBody.fileUrl;
    const newspaperType = reqBody.provider;

    if (!fileUrl || !newspaperType) {
      return NextResponse.json({ error: "Missing PDF fileUrl or provider type" }, { status: 400 });
    }

    const apiUrl = getApiUrl("/api/extract/advanced/newspaper");
    
    console.log(`Forwarding newspaper extraction to FastAPI Backend: ${apiUrl}`);

    const response = await fetch(apiUrl, {
       method: 'POST',
       headers: {
           'Content-Type': 'application/json'
       },
       body: JSON.stringify({
           fileUrl: fileUrl,
           provider: newspaperType
       })
    });

    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const detailMsg = typeof errData.detail === 'string' ? errData.detail : (errData.detail ? JSON.stringify(errData.detail) : null);
        throw new Error(detailMsg || errData.error || `Backend returned ${response.status}`);
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (err: any) {
    console.error("Newspaper Extraction Error:", err);
    return NextResponse.json({ 
       error: "Execution crashed at: " + (err.message || String(err)),
       stack: err.stack 
    }, { status: 500 });
  }
}
