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
    const buffer = Buffer.from(arrayBuffer);

    // Proxy the massive newspaper PDF to the Python Extractor for robust PyMuPDF parsing
    const proxyData = new FormData();
    proxyData.append("pdf", new Blob([buffer], { type: "application/pdf" }), "newspaper.pdf");
    
    const extractRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL }/api/extract/advanced/pdf`, {
        method: "POST",
        body: proxyData
    });
    
    if (!extractRes.ok) {
        const errorData = await extractRes.json().catch(() => ({}));
        throw new Error(errorData.detail || "Python Extractor failed to parse Newspaper PDF");
    }
    
    const data = await extractRes.json();
    let extractedText = data.text;
    
    if (!extractedText || extractedText.trim().length < 100) {
        throw new Error("Python Extractor returned zero comprehensible text block structures.");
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
