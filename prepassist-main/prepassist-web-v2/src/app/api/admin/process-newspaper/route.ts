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
    You MUST extract a MINIMUM of 10 to 12 completely distinct, highly important articles. 

    You MUST output your ENTIRE response as a RAW JSON array of objects.
    Each object MUST have:
    - title (String): The exact UPSC Syllabus topic name.
    - tags (Array of Strings): e.g. ["GS2", "International Relations"].
    - content (String): A detailed UPSC Mains analysis.
    
    Format using explicit sub-headings within the 'content' string.`;

    let resultText = "";

    if (!googleApiKey && !openRouterKey) {
       throw new Error("CRITICAL: Both Google API and OpenRouter API keys are missing. Extraction cannot proceed.");
    }

    console.log("Engaging Gemini 2.5 Flash for Newspaper Synthesis...");
    try {
        if (!googleApiKey) throw new Error("Google API Key missing, jumping to OpenRouter fallback.");
        const genAI = new GoogleGenerativeAI(googleApiKey);
        const model = genAI.getGenerativeModel({ 
            model: "gemini-2.5-flash", 
            generationConfig: {
                responseMimeType: "application/json",
            }
        });
        const genResult = await model.generateContent([prompt, extractedText]);
        resultText = genResult.response.text().trim();
    } catch (gError: any) {
        console.warn(`Gemini Processing Failed: ${gError.message}. Initiating OpenRouter Fallback...`);
        if (!openRouterKey) {
            throw new Error(`Gemini Validation Crash: ${gError.message}. No OpenRouter fallback key available.`);
        }
        
        try {
            const orResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${openRouterKey}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: "openai/gpt-4o-mini",
                    messages: [
                        { role: "system", content: "You are a top-tier UPSC Civil Services Examiner." },
                        { role: "user", content: prompt + "\n\nTEXT:\n" + extractedText }
                    ]
                })
            });
            
            if (!orResponse.ok) {
                const orErrorData = await orResponse.json();
                throw new Error(`OpenRouter returned status ${orResponse.status}: ${JSON.stringify(orErrorData)}`);
            }
            
            const orData = await orResponse.json();
            resultText = orData.choices[0].message.content.trim();
            console.log("Successfully processed via OpenRouter Fallback.");
        } catch (orError: any) {
            throw new Error(`CRITICAL: Both primary Gemini API and OpenRouter fallback failed! Gemini Error: ${gError.message} | OpenRouter Error: ${orError.message}`);
        }
    }
    
    if (!resultText) {
       throw new Error(`The AI successfully read the document but output 0 items! Ensure the document isn't purely custom fonts.`);
    }
    
    // Robust JSON Sanitization & Repair Engine
    const sanitizeAndParseJson = (text: string) => {
        try {
            // 1. Clean Markdown wrappers
            let cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
            
            // 2. Extract the actual JSON block if there's surrounding text
            const firstBracket = cleanText.indexOf('[');
            const lastBracket = cleanText.lastIndexOf(']');
            if (firstBracket !== -1 && lastBracket !== -1) {
                cleanText = cleanText.substring(firstBracket, lastBracket + 1);
            }

            // 3. Attempt direct parse
            return JSON.parse(cleanText);
        } catch (initialError) {
            console.warn("Initial JSON parse failed, attempting auto-repair...");
            
            // 4. Truncation Repair: If it looks like it was cut off, try adding closing brackets
            try {
                let repairedText = text.trim();
                if (!repairedText.endsWith(']')) {
                    // Primitive but effective bracket balancing for truncated arrays
                    if (repairedText.includes('{') && !repairedText.endsWith('}')) {
                        repairedText += '"}'; // Close any open string/object
                    }
                    if (!repairedText.endsWith(']')) {
                        repairedText += ' ]'; // Close the array
                    }
                }
                return JSON.parse(repairedText);
            } catch (repairError) {
                // 5. Final Regex Extract Fallback
                const match = text.match(/\[[\s\S]*\]/);
                if (match) return JSON.parse(match[0]);
                throw initialError;
            }
        }
    };

    try {
        const parsedResults = sanitizeAndParseJson(resultText);
        if (Array.isArray(parsedResults)) {
            return NextResponse.json({ results: parsedResults });
        } else if (parsedResults && Array.isArray(parsedResults.results)) {
            return NextResponse.json({ results: parsedResults.results });
        } else {
            throw new Error("AI returned malformed data structure.");
        }
    } catch (parseError: any) {
        throw new Error(`Gemini generated malformed JSON. Error: ${parseError.message}. We attempted to repair it but failed. Try processing a smaller file.`);
    }
      
  } catch (err: any) {
    console.error("Newspaper Extraction Error:", err);
    return NextResponse.json({ 
       error: "Execution crashed at: " + (err.message || String(err)),
       stack: err.stack 
    }, { status: 500 });
  }
}
