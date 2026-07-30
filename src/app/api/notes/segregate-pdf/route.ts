import { NextResponse } from 'next/server';
import { segregateTextToSubjects } from '@/lib/pdf-segregator';
import { getPdfCache, setPdfCache } from '@/lib/pdf-cache';

export const runtime = 'nodejs';
export const maxDuration = 300; 

export async function POST(req: Request) {
  try {
    let fileUrl: string | null = null;
    let pdfTitle: string = "Document";
    let buffer: Buffer | null = null;

    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('pdf') as File | null;
      pdfTitle = (formData.get('title') as string) || (file?.name || "Document");

      if (file) {
        const arrayBuffer = await file.arrayBuffer();
        buffer = Buffer.from(arrayBuffer);
      }
    } else {
      const body = await req.json();
      fileUrl = body.fileUrl || null;
      pdfTitle = body.pdfTitle || body.title || "Document";
    }

    if (!buffer && fileUrl) {
      // Fetch PDF buffer from fileUrl
      const res = await fetch(fileUrl);
      if (!res.ok) {
        throw new Error(`Failed to download PDF from storage URL: ${res.statusText}`);
      }
      const arrayBuffer = await res.arrayBuffer();
      buffer = Buffer.from(arrayBuffer);
    }

    if (!buffer) {
      return NextResponse.json({ error: "Missing PDF file payload or fileUrl" }, { status: 400 });
    }

    // Step 1: Check PDF text extraction cache or extract via pdf2json
    let extractedText = await getPdfCache(buffer, 'raw_text');

    if (!extractedText) {
      let finalBuffer = buffer;

      // XRef Reconstruction Engine
      try {
        const { PDFDocument } = await import('pdf-lib');
        const tempDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const rebuiltBytes = await tempDoc.save();
        finalBuffer = Buffer.from(rebuiltBytes);
      } catch (rebuildErr) {
        console.warn("[Segregate API] PDF-lib reconstruction skipped:", rebuildErr);
      }

      const PDFParser = (await import("pdf2json")).default;
      extractedText = await new Promise<string>((resolve, reject) => {
        const pdfParser = new PDFParser(null, true);
        pdfParser.on("pdfParser_dataError", (errData: any) => reject(errData.parserError));
        pdfParser.on("pdfParser_dataReady", () => resolve(pdfParser.getRawTextContent()));
        pdfParser.parseBuffer(finalBuffer);
      });

      if (!extractedText || extractedText.trim().length < 50) {
        throw new Error("No readable text found in PDF. Ensure the file contains text and is not purely scanned images.");
      }

      await setPdfCache(buffer, 'raw_text', extractedText);
    }

    // Step 2: Run low-token subject segregation
    const segregatedNotes = await segregateTextToSubjects(extractedText, pdfTitle);

    return NextResponse.json({
      success: true,
      notes: segregatedNotes,
      textLength: extractedText.length
    });

  } catch (err: any) {
    console.error("[Segregate PDF Route Error]:", err);
    return NextResponse.json({ error: err.message || String(err) }, { status: 500 });
  }
}
