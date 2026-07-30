import { NextResponse } from 'next/server';
import { getApiUrl } from '@/lib/api';
import { cleanNewspaperText, scoreAndFilterUPSCContent } from '@/lib/newspaper-cleaner';
import { getPdfCache, setPdfCache } from '@/lib/pdf-cache';

export const runtime = 'nodejs';
export const maxDuration = 300; // Allows up to 5 minutes for massive newspaper payload inference

export async function POST(req: Request) {
  try {
    const reqBody = await req.json();
    const fileUrl = reqBody.fileUrl;
    const newspaperType = reqBody.provider || "Daily Newspaper";

    if (!fileUrl) {
      return NextResponse.json({ error: "Missing PDF fileUrl or provider type" }, { status: 400 });
    }

    // Step 1: Attempt external FastAPI Backend with a 15s timeout
    const apiUrl = getApiUrl("/api/extract/advanced/newspaper");
    console.log(`[Process Newspaper] Attempting FastAPI Backend: ${apiUrl}`);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileUrl: fileUrl,
          provider: newspaperType
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        if (data && Array.isArray(data.results) && data.results.length >= 10) {
          console.log(`[Process Newspaper] FastAPI returned ${data.results.length} articles (>= 10). Serving FastAPI result.`);
          return NextResponse.json(data);
        }
        console.warn(`[Process Newspaper] FastAPI returned ${data?.results?.length || 0} articles (< 10 requirement). Falling back to Native High-Yield Extraction Engine.`);
      }
    } catch (fastApiErr: any) {
      console.warn(`[Process Newspaper] FastAPI backend skipped/timed out: ${fastApiErr.message || String(fastApiErr)}. Executing Native High-Yield Extraction Engine.`);
    }

    // Step 2: Native High-Yield Extraction Engine (Target: 10 - 15+ UPSC Articles)
    console.log(`[Process Newspaper] Downloading PDF binary from ${fileUrl}...`);
    const pdfRes = await fetch(fileUrl);
    if (!pdfRes.ok) {
      throw new Error(`Failed to download newspaper PDF from storage: ${pdfRes.statusText}`);
    }

    const arrayBuffer = await pdfRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Extract raw text using PDF parser cache & pdf-lib structure repair
    let rawText = await getPdfCache(buffer, 'raw_text');
    if (!rawText) {
      let finalBuffer = buffer;
      try {
        const { PDFDocument } = await import('pdf-lib');
        const tempDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const rebuiltBytes = await tempDoc.save();
        finalBuffer = Buffer.from(rebuiltBytes);
      } catch (rebuildErr) {
        console.warn("[Process Newspaper] pdf-lib repair skipped:", rebuildErr);
      }

      const PDFParser = (await import("pdf2json")).default;
      rawText = await new Promise<string>((resolve, reject) => {
        const pdfParser = new PDFParser(null, true);
        pdfParser.on("pdfParser_dataError", (errData: any) => reject(errData.parserError));
        pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
        pdfParser.parseBuffer(finalBuffer);
      });

      if (!rawText || rawText.trim().length < 100) {
        throw new Error("No readable text extracted from newspaper PDF.");
      }

      await setPdfCache(buffer, 'raw_text', rawText);
    }

    // Apply Noise Cleaner & UPSC Subject Scorer with 65,000 char capacity
    const cleanedText = cleanNewspaperText(rawText);
    const prefilteredText = scoreAndFilterUPSCContent(cleanedText, 65000);

    const todayStr = new Date().toISOString().split('T')[0];

    const systemPrompt = `You are a Senior UPSC Civil Services Current Affairs Editor for PrepAssist.
Your task is to analyze the extracted text from today's newspaper (${newspaperType}) and extract/synthesize AT LEAST 10 TO 15 DISTINCT, HIGH-YIELD UPSC CURRENT AFFAIRS ARTICLES.

CRITICAL INSTRUCTIONS:
1. You MUST generate AT LEAST 10 to 15 distinct articles. Do NOT stop at 5 articles.
2. Scan through all sections of the document: Polity & Governance, Economy, Environment & Climate, International Relations, Science & Technology, Agriculture, History & Culture, Social Issues, Ethics & Administration.
3. For each article, include:
   - "title": Clear, professional editorial headline (e.g., "Supreme Court Rulings on Electoral Reforms & Free Speech").
   - "source": Newspaper name (e.g., "${newspaperType}").
   - "publishDate": "${todayStr}".
   - "tags": Array of 3-5 relevant subject hashtags (e.g., ["#polity", "#supremecourt", "#gs2"]).
   - "content": Comprehensive, textbook-style Markdown study notes containing main headers (#), key subheadings (##), bold keywords, background context, key facts, and analytical Mains takeaways.
4. Filter out sports, entertainment, local crimes, stock quotes, and advertisement fluff. Keep strictly UPSC syllabus relevant content.`;

    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    let extractedArticles: any[] = [];

    // Attempt Gemini 2.5 Flash first with native responseSchema
    if (geminiKey) {
      try {
        const { GoogleGenerativeAI, SchemaType } = await import('@google/generative-ai');
        const genAI = new GoogleGenerativeAI(geminiKey);

        const model = genAI.getGenerativeModel({
          model: 'gemini-2.5-flash',
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: SchemaType.ARRAY,
              items: {
                type: SchemaType.OBJECT,
                properties: {
                  title: { type: SchemaType.STRING },
                  source: { type: SchemaType.STRING },
                  publishDate: { type: SchemaType.STRING },
                  tags: {
                    type: SchemaType.ARRAY,
                    items: { type: SchemaType.STRING }
                  },
                  content: { type: SchemaType.STRING }
                },
                required: ['title', 'source', 'publishDate', 'tags', 'content']
              }
            }
          }
        });

        console.log(`[Process Newspaper] Calling Gemini 2.5 Flash with ${prefilteredText.length} chars payload...`);
        const result = await model.generateContent(`${systemPrompt}\n\nNEWSPAPER TEXT:\n${prefilteredText}`);
        const responseText = result.response.text();

        extractedArticles = JSON.parse(responseText);
        console.log(`[Process Newspaper] Gemini 2.5 Flash generated ${extractedArticles.length} articles.`);
      } catch (geminiErr: any) {
        console.warn("[Process Newspaper] Gemini extraction failed, trying OpenRouter fallback:", geminiErr.message || String(geminiErr));
      }
    }

    // OpenRouter fallback if Gemini is missing or returned fewer than 8 articles
    if ((!extractedArticles || extractedArticles.length < 8) && openRouterKey) {
      console.log(`[Process Newspaper] Calling OpenRouter fallback for high-yield article extraction...`);
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${openRouterKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "openai/gpt-4o-mini",
          messages: [{
            role: "user",
            content: `${systemPrompt}\n\nReturn a valid JSON array of objects with keys: title, source, publishDate, tags, content.\n\nNEWSPAPER TEXT:\n${prefilteredText}`
          }],
          response_format: { type: "json_object" },
          temperature: 0.2
        })
      });

      if (res.ok) {
        const data = await res.json();
        const rawContent = data.choices[0]?.message?.content?.trim() || "";
        let parsed = JSON.parse(rawContent);
        if (!Array.isArray(parsed) && parsed.articles && Array.isArray(parsed.articles)) {
          parsed = parsed.articles;
        }
        if (!Array.isArray(parsed) && parsed.results && Array.isArray(parsed.results)) {
          parsed = parsed.results;
        }
        if (Array.isArray(parsed) && parsed.length > 0) {
          extractedArticles = parsed;
          console.log(`[Process Newspaper] OpenRouter fallback generated ${extractedArticles.length} articles.`);
        }
      }
    }

    if (!extractedArticles || extractedArticles.length === 0) {
      throw new Error("Failed to extract articles from newspaper text.");
    }

    // Normalize and sanitize tags & properties
    const finalResults = extractedArticles.map((art: any) => ({
      title: art.title || "UPSC Current Affairs Article",
      source: art.source || newspaperType,
      publishDate: art.publishDate || todayStr,
      tags: (art.tags || []).map((t: string) => t.replace(/^#/, '').toLowerCase().trim()).filter(Boolean),
      content: art.content || `# ${art.title}\n\nComprehensive current affairs notes.`
    }));

    return NextResponse.json({
      success: true,
      provider: newspaperType,
      results: finalResults,
      count: finalResults.length
    });

  } catch (err: any) {
    console.error("[Process Newspaper Route Error]:", err);
    return NextResponse.json({ 
       error: "Execution crashed at: " + (err.message || String(err)),
       stack: err.stack 
    }, { status: 500 });
  }
}
