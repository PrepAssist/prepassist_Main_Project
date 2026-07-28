import { NextResponse } from 'next/server';

// Native aggressive timeout extension for heavy PDF document arrays.
export const maxDuration = 60; 

function bufferToGenerativePart(buffer: Buffer, mimeType: string) {
    return {
        inlineData: {
            data: buffer.toString("base64"),
            mimeType,
        },
    };
}

export async function POST(req: Request) {
    try {
        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        
        if (!file) {
            return NextResponse.json({ error: "Missing Target PDF Documentation Matrix." }, { status: 400 });
        }

        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
        
        const backendFormData = new FormData();
        backendFormData.append('file', file);
        
        const response = await fetch(`${apiUrl}/admin/xray-pdf-parse`, {
            method: "POST",
            headers: {
                "Authorization": req.headers.get("Authorization") || ""
            },
            body: backendFormData
        });

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`XRay PDF Parse API failed: ${response.statusText} - ${errText}`);
        }

        const data = await response.json();
        return NextResponse.json(data);
    } catch (e: any) {
        console.error("PDF Flash Extractor Node Panic:", e);
        return NextResponse.json({ error: e.message || "Hardware or Network execution layer dropped." }, { status: 500 });
    }
}
