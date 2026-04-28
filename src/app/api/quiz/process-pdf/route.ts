import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const maxDuration = 60;
import { PDFDocument } from 'pdf-lib';
import crypto from 'crypto';
import { db } from "@/lib/firebase";
import { doc, getDoc, setDoc } from "firebase/firestore";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("pdf") as File | null;
    const languageOption = formData.get("language") as string || "English";
    
    if (!file) return NextResponse.json({ error: "Missing PDF." }, { status: 400 });
    const buffer = Buffer.from(await file.arrayBuffer());
    
    const pdfHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const cacheRef = doc(db, 'global_cache_pdfs', pdfHash);
    const cacheSnap = await getDoc(cacheRef);
    if (cacheSnap.exists()) return NextResponse.json({ results: cacheSnap.data().results });

    const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    const genAI = new GoogleGenerativeAI(googleKey!);
    const model = genAI.getGenerativeModel({ 
        model: "gemini-2.5-flash",
        generationConfig: { responseMimeType: "application/json" }
    });

    const PDFParser = (await import("pdf2json")).default;
    const rawText = await new Promise<string>((resolve, reject) => {
        const pdfParser = new PDFParser(null, 1);
        pdfParser.on("pdfParser_dataError", (e: any) => reject(e.parserError));
        pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
        pdfParser.parseBuffer(buffer);
    });

    const prompt = `Extract EVERY MCQ from this text into a JSON Array. Language: ${languageOption}. Schema: [{ "questionText": "...", "options": [{ "id": "a", "text": "..." }, ...], "correctOptionId": "a", "explanation": "..." }]. Text: ${rawText.substring(0, 50000)}`;

    console.log(`Executing Gemini 2.5 MCQ Extraction...`);
    const result = await model.generateContent([prompt]);
    const response = await result.response;
    const aiText = response.text();

    let finalResults: any[] = [];
    try {
        finalResults = JSON.parse(aiText.replace(/```json/g, '').replace(/```/g, '').trim());
    } catch (err) {
        const match = aiText.match(/\[[\s\S]*\]/);
        finalResults = match ? JSON.parse(match[0]) : [];
    }

    if (!Array.isArray(finalResults)) finalResults = (finalResults as any).questions || [];
    finalResults = finalResults.filter(q => q && q.questionText);

    if (finalResults.length < 90) return NextResponse.json({ error: `Found only ${finalResults.length} questions. Minimum 90 required.` }, { status: 400 });
    
    await setDoc(cacheRef, { results: finalResults, hash: pdfHash });
    return NextResponse.json({ results: finalResults });

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
