import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 300; 

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('pdf') as File | null;

    if (!file) {
      return NextResponse.json({ error: "Missing PDF file payload" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let finalBuffer = buffer;

    // Proactive XRef Reconstruction Engine
    // pdf-lib natively sanitizes and rebuilds complex or broken XRef headers inside the PDF
    try {
       const { PDFDocument } = await import('pdf-lib');
       const tempDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
       const rebuiltBytes = await tempDoc.save();
       finalBuffer = Buffer.from(rebuiltBytes);
    } catch (rebuildErr) {
       console.warn("PDF-lib reconstruction skipped:", rebuildErr);
    }

    const PDFParser = (await import("pdf2json")).default;
    let extractedText = await new Promise<string>((resolve, reject) => {
       const pdfParser = new PDFParser(null, true);
       pdfParser.on("pdfParser_dataError", (errData: any) => reject(errData.parserError));
       pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
       
       // Run extraction on the chemically cleaned and structurally repaired binary
       pdfParser.parseBuffer(finalBuffer);
    });

    if (!extractedText || extractedText.trim().length < 50) {
       throw new Error("No readable text found. Ensure the PDF is not purely scanned images without OCR.");
    }

    if (extractedText.length > 400000) {
       extractedText = extractedText.substring(0, 400000); 
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) {
       return NextResponse.json({
         chunks: {
            "Economy": "Mock Economy data since API key is missing. " + extractedText.substring(0, 100),
            "History": "Mock History data since API key is missing."
         }
       });
    }

    const prompt = `You are an expert UPSC instructor and data extraction AI.
I have extracted raw text from a PDF study document.
Your job is to read the raw text and automatically categorize all relevant information into chunks based on the following Core Subjects:
"Geography", "History", "Art & Culture", "Economy", "Environment", "Polity", "Science and Technology".

CRITICAL INSTRUCTION: DO NOT summarize the content into short key points. You MUST retain all the comprehensive paragraphs, detailed explanations, and factual depths natively present in the text. 
Convert the messy raw text into fully comprehensive, highly detailed readable textbook-style notes for each subject.

Rules:
1. For each chunk of information, classify it into ONE of those subjects.
2. Group all chunks belonging to the same subject together.
3. For each subject that has data, write a beautifully detailed Markdown study note retaining the full original context and paragraphs. Format using # Main Headers, ## Sub-Topics, and **Bold** keywords. Do NOT reduce everything to tiny bullet points.
4. Output your response strictly as a valid JSON object. DO NOT output markdown code blocks wrapping the JSON. Just output raw JSON.
5. The JSON keys MUST be exactly from the allowed subjects list. If a subject has no relevant data in the PDF, do not include that key.
6. The JSON values MUST be the formatted Markdown strings.

Example valid output:
{
  "Economy": "# Economy Extract\\n\\n- The GDP grew by **5%**...\\n",
  "History": "# History Extract\\n\\n- In the year **1857**...\\n"
}

RAW EXTRACT:
${extractedText}`;

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openRouterKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "openai/gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        response_format: { type: "json_object" },
        max_tokens: 16000
      })
    });

    if (!response.ok) throw new Error("AI Clean-Up failed: " + response.statusText);
    const data = await response.json();
    
    let resultText = data.choices[0]?.message?.content?.trim() || "{}";
    
    // Proactively strip markdown code blocks if the AI returned them despite instructions
    if (resultText.startsWith("```json")) {
       resultText = resultText.replace(/^```json\s*/i, '');
       resultText = resultText.replace(/\s*```$/i, '');
    } else if (resultText.startsWith("```")) {
       resultText = resultText.replace(/^```\s*/i, '');
       resultText = resultText.replace(/\s*```$/i, '');
    }
    resultText = resultText.trim();
    
    let chunks: any = {};
    try {
       chunks = JSON.parse(resultText);
    } catch(e) {
       console.warn("JSON parse failed, falling back to regex extraction for truncated payload...");
       // Robust extraction for truncated JSON strings matching our exact requested keys
       const subjectRegex = /"(Geography|History|Art & Culture|Economy|Environment|Polity|Science and Technology)"\s*:\s*"([^"]*(?:\\"[^"]*)*)(?:"|$)/g;
       let match;
       while ((match = subjectRegex.exec(resultText)) !== null) {
           const subject = match[1];
           let content = match[2];
           // Unescape common JSON string escapes natively
           content = content.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
           chunks[subject] = content;
       }
       if (Object.keys(chunks).length === 0) {
           console.error("Failed to salvage any keys from invalid JSON:", resultText.substring(0, 500));
           throw new Error("AI returned invalid JSON format. Document may be too massive to safely categorize in one pass.");
       }
    }
    
    return NextResponse.json({ chunks });
      
  } catch (err: any) {
    console.error("Notes PDF Multi-Split Extraction Error:", err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
