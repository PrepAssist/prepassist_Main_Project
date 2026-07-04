import { NextResponse } from 'next/server';

export const maxDuration = 60; 

export async function POST(req: Request) {
    try {
        const authHeader = req.headers.get("Authorization");
        const token = authHeader?.split(" ")[1];
        
        if (!token) return NextResponse.json({ error: "Missing Security Token" }, { status: 401 });

        let user;
        let adminDb;
        try {
            const { adminAuth, adminDb: dbInstance } = await import('@/lib/firebase-admin');
            const decodedToken = await adminAuth.verifyIdToken(token);
            user = { id: decodedToken.uid };
            adminDb = dbInstance;
        } catch (e) {
            return NextResponse.json({ error: "Unauthenticated Node." }, { status: 401 });
        }

        const userDoc = await adminDb.collection("users").doc(user.id).get();
        if (!userDoc.exists || userDoc.data()?.role !== "admin") {
            return NextResponse.json({ error: "Insufficient Matrix Clearance." }, { status: 403 });
        }

        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        
        if (!file) {
            return NextResponse.json({ error: "Missing Target PDF Documentation Matrix." }, { status: 400 });
        }

        const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ;
        
        const pythonFormData = new FormData();
        pythonFormData.append("file", file);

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
            console.error("Python X-Ray API Failed:", errorData);
            return NextResponse.json(
                { error: errorData.detail || 'Python X-Ray Engine Failure' }, 
                { status: response.status }
            );
        }

        const data = await response.json();
        
        // Cache it
        try {
            const arrayBuffer = await file.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            const { setPdfCache } = await import('@/lib/pdf-cache');
            if (data.text) {
                await setPdfCache(buffer, 'raw_text', data.text);
            }
        } catch(err) {
            console.log("Caching failed, ignoring:", err);
        }

        return NextResponse.json({ success: true, text: data.text });
    } catch (e: any) {
        console.error("X-Ray Proxy Node Panic:", e);
        return NextResponse.json({ error: e.message || "Hardware or Network execution layer dropped." }, { status: 500 });
    }
}
