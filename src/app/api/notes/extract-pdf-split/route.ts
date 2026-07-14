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

    const { getPdfCache, setPdfCache } = await import('@/lib/pdf-cache');
    const cachedSplit = await getPdfCache(buffer, 'ai_split');
    if (cachedSplit) {
        return NextResponse.json({ chunks: cachedSplit });
    }

    let extractedText = await getPdfCache(buffer, 'raw_text');

    if (!extractedText) {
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
        extractedText = await new Promise<string>((resolve, reject) => {
           const pdfParser = new PDFParser(null, true);
           pdfParser.on("pdfParser_dataError", (errData: any) => reject(errData.parserError));
           pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
           
           // Run extraction on the chemically cleaned and structurally repaired binary
           pdfParser.parseBuffer(finalBuffer);
        });

        if (!extractedText || extractedText.trim().length < 50) {
           throw new Error("No readable text found. Ensure the PDF is not purely scanned images without OCR.");
        }
        
        await setPdfCache(buffer, 'raw_text', extractedText);
    }

    // Phase 2: Parallel Chunk Engine to bypass LLM 16k Output Limits
    // We split massive documents into ~50,000 character blocks (approx 12,000 tokens)
    const MAX_CHUNK_LENGTH = 50000;
    const textChunks: string[] = [];
    for (let i = 0; i < extractedText.length; i += MAX_CHUNK_LENGTH) {
        textChunks.push(extractedText.substring(i, i + MAX_CHUNK_LENGTH));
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

    const processChunk = async (chunkText: string, index: number) => {
        const prompt = `You are an expert UPSC instructor and data extraction AI.
I have extracted raw text from PART ${index + 1} of a massive PDF study document.
Your job is to read this specific text chunk and automatically categorize all relevant information into the following Core Subjects:
"Geography", "History", "Art & Culture", "Economy", "Environment", "Polity", "Science and Technology".

CRITICAL INSTRUCTION: DO NOT summarize the content into short key points. You MUST retain all the comprehensive paragraphs, detailed explanations, and factual depths natively present in the text. 
Convert the messy raw text into fully comprehensive, highly detailed readable textbook-style notes for each subject.

Rules:
1. For each piece of information, classify it into ONE of those subjects.
2. Group all facts belonging to the same subject together.
3. For each subject that has data, write a beautifully detailed Markdown study note retaining the full original context and paragraphs. Format using # Main Headers, ## Sub-Topics, and **Bold** keywords. Do NOT reduce everything to tiny bullet points.
4. Output your response strictly as a valid JSON object. DO NOT output markdown code blocks wrapping the JSON. Just output raw JSON.
5. The JSON keys MUST be exactly from the allowed subjects list. If a subject has no relevant data in this specific text chunk, do not include that key.
6. The JSON values MUST be the formatted Markdown strings.

RAW EXTRACT PART ${index + 1}:
${chunkText}`;

        try {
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

            if (!response.ok) {
                console.warn(`Chunk ${index + 1} API failed:`, response.statusText);
                return {};
            }
            const data = await response.json();
            let resultText = data.choices[0]?.message?.content?.trim() || "{}";
            
            // Clean up markdown blocks
            if (resultText.startsWith("```json")) {
               resultText = resultText.replace(/^```json\s*/i, '');
               resultText = resultText.replace(/\s*```$/i, '');
            } else if (resultText.startsWith("```")) {
               resultText = resultText.replace(/^```\s*/i, '');
               resultText = resultText.replace(/\s*```$/i, '');
            }
            
            return JSON.parse(resultText.trim());
        } catch (e) {
            console.error(`Chunk ${index + 1} processing failed:`, e);
            return {}; // Fail silently for individual chunks to salvage the rest
        }
    };

    console.log(`Processing ${textChunks.length} chunks in parallel to bypass limits...`);
    const results = await Promise.all(textChunks.map((chunk, i) => processChunk(chunk, i)));

    // Phase 3: Matrix Merging
    const mergedChunks: Record<string, string> = {};
    for (const chunkObj of results) {
        for (const [subject, content] of Object.entries(chunkObj)) {
            if (typeof content === "string" && content.trim().length > 10) {
                if (!mergedChunks[subject]) {
                    mergedChunks[subject] = content;
                } else {
                    mergedChunks[subject] += "\n\n" + content;
                }
            }
        }
    }

    if (Object.keys(mergedChunks).length === 0) {
        throw new Error("AI failed to extract any relevant subject categories from the document.");
    }

    await setPdfCache(buffer, 'ai_split', mergedChunks);
    return NextResponse.json({ chunks: mergedChunks });
      
  } catch (err: any) {
    console.error("Notes PDF Multi-Split Extraction Error:", err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
