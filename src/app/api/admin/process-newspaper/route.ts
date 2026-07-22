import { NextResponse } from 'next/server';
import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import { cleanNewspaperText, scoreAndFilterUPSCContent } from '@/lib/newspaper-cleaner';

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

    // Zero-Cost Local Pre-Cleaning & UPSC Keyword Filtering:
    // Reduces 100k raw text dump down to ~15k-20k high-yield characters (~3.5k-5k tokens)
    const cleanedText = cleanNewspaperText(extractedText);
    const filteredText = scoreAndFilterUPSCContent(cleanedText, 20000);

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    const googleApiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";

    const prompt = `You are a top-tier UPSC Civil Services Examiner analyzing today's ${newspaperType}. 
Extract 8 to 10 distinct, high-yield UPSC topics from this pre-filtered text.
Keep contents concise, analytical, and structured with sub-headings. Focus strictly on exam-relevant details.`;

    let resultText = "";

    if (!googleApiKey && !openRouterKey) {
       throw new Error("CRITICAL: Both Google API and OpenRouter API keys are missing. Extraction cannot proceed.");
    }

    console.log("Engaging Gemini 2.5 Flash for Newspaper Synthesis with Structured Schema...");
    try {
        if (!googleApiKey) throw new Error("Google API Key missing, jumping to OpenRouter fallback.");
        const genAI = new GoogleGenerativeAI(googleApiKey);
        const model = genAI.getGenerativeModel({ 
            model: "gemini-2.5-flash", 
            generationConfig: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: SchemaType.ARRAY,
                    description: "Array of extracted UPSC topics from daily newspaper.",
                    items: {
                        type: SchemaType.OBJECT,
                        properties: {
                            title: { type: SchemaType.STRING, description: "Exact UPSC Syllabus topic title." },
                            tags: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING }, description: "Syllabus tags (e.g. ['GS2', 'Polity'])." },
                            content: { type: SchemaType.STRING, description: "Concise UPSC Mains analytical summary." }
                        },
                        required: ["title", "tags", "content"]
                    }
                }
            }
        });
        const genResult = await model.generateContent([prompt, filteredText]);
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
                    response_format: { type: "json_object" },
                    messages: [
                        { role: "system", content: "You are a top-tier UPSC Civil Services Examiner. Return JSON array under key 'results'." },
                        { role: "user", content: prompt + "\n\nTEXT:\n" + filteredText }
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
    
    // ===== ROBUST JSON SANITIZATION & REPAIR ENGINE v2 =====

    /**
     * Deep-cleans a raw AI text response into valid JSON.
     * Handles: markdown wrappers, unescaped newlines/tabs/control chars
     * inside string values, unescaped internal quotes, truncated output,
     * and bracket imbalance.
     */
    const sanitizeAndParseJson = (raw: string): any[] => {
        // Phase 1: Strip markdown fences and extract the JSON array region
        let text = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
        const firstBracket = text.indexOf('[');
        const lastBracket = text.lastIndexOf(']');
        if (firstBracket !== -1 && lastBracket > firstBracket) {
            text = text.substring(firstBracket, lastBracket + 1);
        } else if (firstBracket !== -1) {
            // Truncated — no closing bracket
            text = text.substring(firstBracket);
        }

        // Phase 2: Character-level walk to escape illegal chars inside JSON string values
        const fixStringEscapes = (src: string): string => {
            const out: string[] = [];
            let inString = false;
            let i = 0;
            while (i < src.length) {
                const ch = src[i];
                if (inString) {
                    if (ch === '\\') {
                        // Keep valid escape sequences; fix invalid ones
                        const next = src[i + 1];
                        if (next && '"\\/bfnrtu'.includes(next)) {
                            out.push(ch, next);
                            i += 2;
                        } else {
                            // Orphan backslash — escape it
                            out.push('\\\\');
                            i++;
                        }
                    } else if (ch === '"') {
                        // Could be end-of-string or unescaped interior quote.
                        // Heuristic: if followed by , : ] } or whitespace then those,
                        // it's likely the real closing quote.
                        const after = src.substring(i + 1).trimStart();
                        if (
                            after.length === 0 ||
                            after[0] === ',' || after[0] === ':' ||
                            after[0] === '}' || after[0] === ']'
                        ) {
                            out.push('"');
                            inString = false;
                            i++;
                        } else {
                            // Interior unescaped quote — escape it
                            out.push('\\"');
                            i++;
                        }
                    } else if (ch === '\n') {
                        out.push('\\n');
                        i++;
                    } else if (ch === '\r') {
                        out.push('\\r');
                        i++;
                    } else if (ch === '\t') {
                        out.push('\\t');
                        i++;
                    } else if (ch.charCodeAt(0) < 0x20) {
                        // Other control characters — strip them
                        i++;
                    } else {
                        out.push(ch);
                        i++;
                    }
                } else {
                    if (ch === '"') {
                        inString = true;
                    }
                    out.push(ch);
                    i++;
                }
            }
            return out.join('');
        };

        const fixed = fixStringEscapes(text);

        // Phase 3: Bracket balancing for truncated output
        const balance = (s: string): string => {
            let opens = 0, openArr = 0;
            let inStr = false;
            for (let i = 0; i < s.length; i++) {
                const c = s[i];
                if (c === '\\' && inStr) { i++; continue; }
                if (c === '"') { inStr = !inStr; continue; }
                if (inStr) continue;
                if (c === '{') opens++;
                if (c === '}') opens--;
                if (c === '[') openArr++;
                if (c === ']') openArr--;
            }
            // If we're inside an unclosed string, close it
            if (inStr) s += '"';
            while (opens > 0) { s += '}'; opens--; }
            while (openArr > 0) { s += ']'; openArr--; }

            // Remove any trailing comma before closing bracket
            s = s.replace(/,\s*([\]}])/g, '$1');
            return s;
        };

        // Phase 4: Try parsing with escalating repair
        // Attempt 1: Direct parse of escape-fixed text
        try { return JSON.parse(fixed); } catch (_e1) { /* continue */ }

        // Attempt 2: Balance brackets and retry
        try { return JSON.parse(balance(fixed)); } catch (_e2) { /* continue */ }

        // Attempt 3: Extract individual JSON objects with regex and assemble array
        console.warn("Standard JSON repair failed. Attempting individual object extraction...");
        const objects: any[] = [];
        // Match top-level {...} blocks greedily
        const objRegex = /\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g;
        let match;
        while ((match = objRegex.exec(fixed)) !== null) {
            try {
                const obj = JSON.parse(match[0]);
                if (obj.title && obj.content) {
                    objects.push(obj);
                }
            } catch {
                // Try fixing this individual object
                try {
                    const obj = JSON.parse(balance(fixStringEscapes(match[0])));
                    if (obj.title && obj.content) {
                        objects.push(obj);
                    }
                } catch { /* skip this object */ }
            }
        }
        if (objects.length > 0) {
            console.log(`Object extraction recovered ${objects.length} valid articles.`);
            return objects;
        }

        // All attempts failed
        throw new Error("All JSON repair strategies exhausted.");
    };

    // ===== PARSE WITH AUTOMATIC RETRY =====
    let parsedResults: any[] | null = null;
    let lastParseError = "";

    // Attempt 1: Parse the original result
    try {
        const parsed: any = sanitizeAndParseJson(resultText);
        if (Array.isArray(parsed) && parsed.length > 0) {
            parsedResults = parsed;
        } else if (parsed && Array.isArray(parsed.results) && parsed.results.length > 0) {
            parsedResults = parsed.results;
        }
    } catch (e: any) {
        lastParseError = e.message;
        console.warn(`First parse attempt failed: ${lastParseError}`);
    }

    // Attempt 2: If first parse failed, retry Gemini with a stricter, simpler prompt
    if (!parsedResults && googleApiKey) {
        console.log("Retrying Gemini with simplified JSON-strict prompt...");
        try {
            const genAI = new GoogleGenerativeAI(googleApiKey);
            const retryModel = genAI.getGenerativeModel({
                model: "gemini-2.5-flash",
                generationConfig: {
                    responseMimeType: "application/json",
                    temperature: 0.1,
                }
            });
            const retryPrompt = `Analyze this ${newspaperType} newspaper text and extract 8-10 important UPSC topics.
Return ONLY a JSON array. Each element must have exactly these keys:
- "title": string (topic name)
- "tags": string array (e.g. ["GS2","Polity"])
- "content": string (analysis, use \\n for newlines, do NOT use literal line breaks inside strings)

CRITICAL: Ensure all strings are properly escaped. Do not use literal newlines inside JSON strings. Use \\n instead.`;

            const retryResult = await retryModel.generateContent([retryPrompt, extractedText.substring(0, 60000)]);
            const retryText = retryResult.response.text().trim();
            const retryParsed = sanitizeAndParseJson(retryText);
            if (Array.isArray(retryParsed) && retryParsed.length > 0) {
                parsedResults = retryParsed;
                console.log(`Retry succeeded with ${parsedResults.length} articles.`);
            }
        } catch (retryError: any) {
            console.warn(`Retry also failed: ${retryError.message}`);
        }
    }

    // Attempt 3: If both Gemini attempts failed, try OpenRouter as final fallback
    if (!parsedResults && openRouterKey) {
        console.log("Final fallback: trying OpenRouter for clean JSON...");
        try {
            const orFallback = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${openRouterKey}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: "openai/gpt-4o-mini",
                    response_format: { type: "json_object" },
                    messages: [
                        { role: "system", content: "Return a JSON object with a 'results' array." },
                        { role: "user", content: `Extract 8 important UPSC topics from this ${newspaperType} text. Return {"results": [{"title":"...","tags":["..."],"content":"..."}]}.\n\nTEXT:\n${extractedText.substring(0, 50000)}` }
                    ]
                })
            });
            if (orFallback.ok) {
                const orData = await orFallback.json();
                const orContent = orData.choices?.[0]?.message?.content?.trim();
                if (orContent) {
                    const orParsed = JSON.parse(orContent);
                    parsedResults = orParsed.results || orParsed;
                    console.log("OpenRouter JSON fallback succeeded.");
                }
            }
        } catch (orErr: any) {
            console.warn(`OpenRouter JSON fallback failed: ${orErr.message}`);
        }
    }

    if (parsedResults && parsedResults.length > 0) {
        return NextResponse.json({ results: parsedResults });
    }

    throw new Error(`All extraction attempts failed. Last error: ${lastParseError || "Unknown"}. The newspaper PDF may contain unreadable content.`);
      
  } catch (err: any) {
    console.error("Newspaper Extraction Error:", err);
    return NextResponse.json({ 
       error: "Execution crashed at: " + (err.message || String(err)),
       stack: err.stack 
    }, { status: 500 });
  }
}
