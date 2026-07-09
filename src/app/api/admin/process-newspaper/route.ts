import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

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

    // 1. Download stream natively from Firebase bypassing constraints
    const pdfResponse = await fetch(fileUrl);
    if (!pdfResponse.ok) {
        throw new Error(`Cloud Storage Native Fetch Failed: ${pdfResponse.statusText}`);
    }

    const arrayBuffer = await pdfResponse.arrayBuffer();
    let buffer = Buffer.from(arrayBuffer);

    // Slice PDF to max 12 pages server-side to avoid gateway timeouts (504)
    try {
        const { PDFDocument } = require('pdf-lib');
        const pdfDoc = await PDFDocument.load(buffer);
        const totalPages = pdfDoc.getPageCount();
        if (totalPages > 12) {
            console.log(`Server-side slicing PDF from ${totalPages} to 12 pages...`);
            const newPdf = await PDFDocument.create();
            const copiedPages = await newPdf.copyPages(pdfDoc, Array.from({length: 12}, (_, i) => i));
            copiedPages.forEach((page: any) => newPdf.addPage(page));
            const slicedPdfBytes = await newPdf.save();
            buffer = Buffer.from(slicedPdfBytes);
        }
    } catch (sliceErr) {
        console.warn("Server-side PDF slicing failed: ", sliceErr);
    }

    // Bypassing Next.js Turbopack CJS interop bugs by using the completely async, DOM-independent pdf2json engine
    const PDFParser = (await import("pdf2json")).default;
    
    let extractedText = await new Promise<string>((resolve, reject) => {
       const pdfParser = new PDFParser(null, 1 as any);
       pdfParser.on("pdfParser_dataError", (errData: any) => reject(errData.parserError));
       pdfParser.on("pdfParser_dataReady", () => {
          resolve(pdfParser.getRawTextContent());
       });
       pdfParser.parseBuffer(buffer);
    });

    // Clean structural metadata tags out of the raw stream to calculate TRUE extracted word count
    const trueOCRWordCount = extractedText.replace(/-+Page \(\d+\) Break-+/g, "").trim().length;

    if (trueOCRWordCount < 100) {
       console.log("No readable text found via pdf2json. Engaging Google Cloud Vision OCR Fallback Pipeline...");
       
        try {
            const { PDFDocument } = require('pdf-lib');

            // 1. Slice PDF to max 5 pages for synchronous limits.
            const pdfDoc = await PDFDocument.load(buffer);
            const totalPages = pdfDoc.getPageCount();
            const pagesToExtract = Math.min(totalPages, 5);
            
            const newPdf = await PDFDocument.create();
            const copiedPages = await newPdf.copyPages(pdfDoc, Array.from({length: pagesToExtract}, (_, i) => i));
            copiedPages.forEach((page: any) => newPdf.addPage(page));
            
            const slicedPdfBytes = await newPdf.save();
            const slicedBase64 = Buffer.from(slicedPdfBytes).toString('base64');
            
            // 2. Instantiate Gemini Client for multimodal OCR fallback
            const apiKeyForOcr = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
            if (!apiKeyForOcr) {
               throw new Error("Missing Google API Credentials for multimodal OCR fallback.");
            }
            const genAIForOcr = new GoogleGenerativeAI(apiKeyForOcr);
            const ocrModel = genAIForOcr.getGenerativeModel({ model: "gemini-2.5-flash" });

            // 3. Dispatch to Gemini processing engine
            const ocrPrompt = "Extract literally all textual data, words, numbers, and references exactly as written from this document. Provide only the raw transcription.";
            const ocrResult = await ocrModel.generateContent([
               {
                  inlineData: {
                     data: slicedBase64,
                     mimeType: 'application/pdf'
                  }
               },
               { text: ocrPrompt }
            ]);

            // 4. Re-construct the OCR text payload
            extractedText = ocrResult.response.text();

            if (!extractedText || extractedText.trim().length < 100) {
               throw new Error("Gemini OCR engine finalized analysis but found zero comprehensible text structures.");
            }
            
        } catch (ocrError: any) {
            throw new Error("Gemini Multimodal OCR Fallback engaged but crashed: " + ocrError.message);
        }
    }

    // AI Context window guardrail: 
    // Truncate to ~100,000 chars to comfortably fit inside GPT-4o's 128k context without timing out the severless function setup.
    if (extractedText.length > 100000) {
       extractedText = extractedText.substring(0, 100000); 
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";

    const prompt = `You are a top-tier UPSC Civil Services Examiner analyzing today's ${newspaperType}. 
    Extract the MOST EXHAUSTIVE, critical high-yield topics from this newspaper's text.
    You MUST extract a MINIMUM of 6 to 8 completely distinct, highly important articles. 

    You MUST output your ENTIRE response as a RAW JSON array of objects.
    Each object MUST have:
    - title (String): The exact UPSC Syllabus topic name.
    - tags (Array of Strings): e.g. ["GS2", "International Relations"].
    - content (String): A detailed UPSC Mains analysis.
    
    Format using explicit sub-headings within the 'content' string.`;

    let resultText = "";

    // STRIP OPENROUTER COMPLETELY (Credits Exhausted)
    // EXCLUSIVE GEMINI 2.5 FLASH INFERENCE
    if (!googleApiKey) {
       throw new Error("CRITICAL: Both GOOGLE_API_KEY and GOOGLE_GENERATIVE_AI_API_KEY are missing from environment keys.");
    }

    console.log("Engaging Gemini 2.5 Flash for Newspaper Synthesis...");
    try {
        const genAI = new GoogleGenerativeAI(googleApiKey);
        const model = genAI.getGenerativeModel({ 
            model: "gemini-1.5-flash", 
            generationConfig: {
                responseMimeType: "application/json",
            }
        });
        const genResult = await model.generateContent([prompt, extractedText]);
        resultText = genResult.response.text().trim();
    } catch (gError: any) {
        throw new Error(`Gemini Validation Crash: ${gError.message}`);
    }
    
    if (!resultText) {
       throw new Error(`The AI successfully read the document but output 0 items! Ensure the document isn't purely custom fonts.`);
    }
    
    // Attempt parsing directly (responseMimeType guarantees JSON array)
    try {
       const parsedResults = JSON.parse(resultText);
       // Check if response is raw dict or array
       if (Array.isArray(parsedResults)) {
           return NextResponse.json({ results: parsedResults });
       } else if (parsedResults && Array.isArray(parsedResults.results)) {
           return NextResponse.json({ results: parsedResults.results });
        } else {
           throw new Error("Invalid output format schema natively.");
       }
    } catch (parseError: any) {
        throw new Error(`Gemini generated structured JSON incorrectly. Error: ${parseError.message} || RAW TEXT: ${resultText}`);
    }
      
  } catch (err: any) {
    console.error("Newspaper Extraction Error:", err);
    return NextResponse.json({ 
       error: "Execution crashed at: " + (err.message || String(err)),
       stack: err.stack 
    }, { status: 500 });
  }
}
