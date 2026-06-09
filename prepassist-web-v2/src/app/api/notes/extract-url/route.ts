import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

export const maxDuration = 60; // Extend timeout for heavy AI/Scraping tasks

export async function POST(req: Request) {
  try {
    const { url } = await req.json();

    if (!url || !url.startsWith("http")) {
      return NextResponse.json({ error: "Invalid URL prefix." }, { status: 400 });
    }

    const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    const stripMarkdownSymbols = (text: string) => {
        return text.replace(/[#*_\-`\[\]]/g, '').replace(/\(http.*?\)/g, '').replace(/\n{3,}/g, '\n\n').trim();
    };

    const genAI = new GoogleGenerativeAI(googleKey!);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    // === HYBRID DETECTION: Handle PDF Links directly ===
    if (url.toLowerCase().endsWith('.pdf')) {
        const pdfResponse = await fetch(url);
        const arrayBuffer = await pdfResponse.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const { PDFDocument } = await import('pdf-lib');
        const PDFParser = (await import("pdf2json")).default;

        const rawText = await new Promise<string>((resolve, reject) => {
            const pdfParser = new PDFParser(null, true);
            pdfParser.on("pdfParser_dataError", (e: any) => reject(e.parserError));
            pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
            pdfParser.parseBuffer(buffer);
        });

        if (!rawText || rawText.trim().length < 10) throw new Error("Empty PDF.");

        const aiResult = await model.generateContent(`COMMAND: Rewrite this raw PDF text into a CLEAN, NEAT PLAIN TEXT document.
STRICT RULES:
1. OUTPUT THE CLEANED TEXT ONLY.
2. NO symbols like #, *, -, _, [, ], (, or ).
3. USE ALL CAPS FOR HEADERS.
4. REMOVE ALL HYPERLINKS.

SOURCE TEXT:
${rawText.substring(0, 40000)}`);
        
        return NextResponse.json({ 
            text: stripMarkdownSymbols(aiResult.response.text()),
            pageTitle: url.split('/').pop() || "Extracted PDF"
        });
    }

    // === WEBSITE PIPELINE: Use Apify for HTML Articles ===
    const APIFY_API_TOKEN = process.env.APIFY_API_TOKEN;
    if (!APIFY_API_TOKEN) {
      return NextResponse.json({ 
          error: "CRITICAL: APIFY_API_TOKEN is missing in your live environment variables. Please add it to Vercel settings!" 
      }, { status: 500 });
    }

    const apifyApiUrl = `https://api.apify.com/v2/acts/apify~website-content-crawler/run-sync-get-dataset-items?token=${APIFY_API_TOKEN}`;

    const runResponse = await fetch(apifyApiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
            startUrls: [{ url }], 
            maxCrawlPages: 1, 
            crawlerType: "playwright:chrome", 
            proxyConfiguration: { 
                useApifyProxy: true,
                groups: ["RESIDENTIAL"] 
            }, 
            saveMarkdown: true,
            useStealth: true,
            pageLoadTimeoutSecs: 60,
            waitBrowserSteps: [
                { "wait": 10000 } // Increased to 10s for heavy academic sites
            ]
        })
    });

    const items = await runResponse.json();
    const sourceText = items[0]?.markdown || items[0]?.text || "";
    
    if (!sourceText) throw new Error("Crawler returned empty content.");

    const aiResult = await model.generateContent(`COMMAND: Rewrite this article into a CLEAN, NEAT PLAIN TEXT document.
STRICT RULES:
1. OUTPUT THE CLEANED TEXT ONLY.
2. NO symbols like #, *, -, _, [, ], (, or ).
3. USE ALL CAPS FOR HEADERS.
4. REMOVE ALL HYPERLINKS.

ARTICLE CONTENT:
${sourceText.substring(0, 40000)}`);
    
    return NextResponse.json({ 
       text: stripMarkdownSymbols(aiResult.response.text() || sourceText),
       pageTitle: (items[0]?.metadata as any)?.title || url.split('/').pop() || "Extracted Resource"
    });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
