import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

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

        const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
        if (!apiKey) return NextResponse.json({ error: "Fatal Error: Missing Native API Credentials." }, { status: 500 });
        
        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        
        if (!file) {
            return NextResponse.json({ error: "Missing Target PDF Documentation Matrix." }, { status: 400 });
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const { getPdfCache, setPdfCache } = await import('@/lib/pdf-cache');
        const cachedRawText = await getPdfCache(buffer, 'raw_text');
        if (cachedRawText && cachedRawText.trim().length > 50) {
            return NextResponse.json({ success: true, text: cachedRawText });
        }

        let extractedText = "";
        try {
            const pdfParse = (await import('pdf-parse')).default;
            const data = await pdfParse(buffer);
            extractedText = data.text;
        } catch (err) {
            console.warn("Native pdf-parse extraction failed or unavailable, falling back to Deep Vision OCR...");
        }

        if (extractedText && extractedText.trim().length > 50) {
            await setPdfCache(buffer, 'raw_text', extractedText);
            return NextResponse.json({ success: true, text: extractedText });
        }

        // Deep Vision Fallback for scanned/raster PDFs
        console.log("PDF appears to be rasterized or scanned. Routing to Gemini 2.5 Flash OCR...");
        const pdfPart = bufferToGenerativePart(buffer, "application/pdf");
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

        const prompt = "Extract absolutely all text mechanically from this academic PDF document exactly matching its linear layout natively. Do not summarize, skip, or format using markdown. Process and extract raw content seamlessly across every page.";

        const result = await model.generateContent([prompt, pdfPart]);
        const responseText = result.response.text();

        if (!responseText || responseText.length < 50) {
            throw new Error("Extraction architecture yielded insufficient matrices. Document may be natively locked or purely blank.");
        }

        await setPdfCache(buffer, 'raw_text', responseText);
        return NextResponse.json({ success: true, text: responseText });
    } catch (e: any) {
        console.error("PDF Flash Extractor Node Panic:", e);
        return NextResponse.json({ error: e.message || "Hardware or Network execution layer dropped." }, { status: 500 });
    }
}
