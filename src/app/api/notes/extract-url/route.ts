import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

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

    if (url.toLowerCase().endsWith('.pdf')) {
        const pdfResponse = await fetch(url);
        const arrayBuffer = await pdfResponse.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const { PDFDocument } = await import('pdf-lib');
        const PDFParser = (await import("pdf2json")).default;

        const rawText = await new Promise<string>((resolve, reject) => {
            const pdfParser = new PDFParser(null, 1);
            pdfParser.on("pdfParser_dataError", (e: any) => reject(e.parserError));
            pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
            pdfParser.parseBuffer(buffer);
        });

        const genAI = new GoogleGenerativeAI(googleKey!);
        const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

        const aiResult = await model.generateContent([
            "Re-format this raw text into a CLEAN, NEAT PLAIN TEXT document. RULES: No symbols (#, *, -, etc.), use ALL CAPS for headers, separate with lines.",
            rawText.substring(0, 40000)
        ]);
        
        return NextResponse.json({ 
            text: stripMarkdownSymbols(aiResult.response.text()),
            pageTitle: url.split('/').pop() || "Extracted PDF"
        });
    }

    const APIFY_API_TOKEN = process.env.APIFY_API_TOKEN;
    const apifyApiUrl = `https://api.apify.com/v2/acts/apify~website-content-crawler/run-sync-get-dataset-items?token=${APIFY_API_TOKEN}`;

    const runResponse = await fetch(apifyApiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startUrls: [{ url }], maxCrawlPages: 1, crawlerType: "playwright:chrome", proxyConfiguration: { useApifyProxy: true }, saveMarkdown: true })
    });

    const items = await runResponse.json();
    const rawMarkdown = items[0]?.markdown || items[0]?.text || "";
    
    const genAI = new GoogleGenerativeAI(googleKey!);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const aiResult = await model.generateContent([
        "Clean this article into NEAT PLAIN TEXT. No symbols (#, *, etc.), ALL CAPS headers, remove links.",
        rawMarkdown.substring(0, 40000)
    ]);
    
    return NextResponse.json({ 
       text: stripMarkdownSymbols(aiResult.response.text() || rawMarkdown),
       pageTitle: (items[0]?.metadata as any)?.title || url.split('/').pop() || "Extracted Resource"
    });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
