import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import crypto from 'crypto';

export const maxDuration = 60;

function bufferToGenerativePart(buffer: Buffer, mimeType: string) {
    return {
        inlineData: {
            data: buffer.toString("base64"),
            mimeType,
        },
    };
}

// Resilient normalizer to handle any minor LLM key shifts or option formats gracefully
function normalizeQuestions(rawQuestions: any[]): any[] {
  if (!Array.isArray(rawQuestions)) return [];
  
  return rawQuestions.map(q => {
    if (!q || typeof q !== 'object') return null;
    
    // 1. Normalize Question Text
    const questionText = q.questionText || q.question || q.text || q.question_text || "";
    
    // 2. Normalize Options
    let options = q.options || q.choices || q.answers || [];
    if (typeof options === 'object' && !Array.isArray(options)) {
      // If options is an object like { "a": "text", "b": "text" }
      options = Object.entries(options).map(([id, text]) => ({ id, text }));
    }
    const normalizedOptions = Array.isArray(options) ? options.map((opt: any) => {
      if (typeof opt === 'string') {
        return { id: '', text: opt };
      }
      return {
        id: String(opt?.id || opt?.key || opt?.option || "").toLowerCase().trim(),
        text: String(opt?.text || opt?.value || opt?.content || "")
      };
    }) : [];
    
    // Fill in option IDs (a, b, c, d) if missing
    normalizedOptions.forEach((opt, idx) => {
      if (!opt.id) {
        opt.id = String.fromCharCode(97 + idx); // a, b, c, d
      }
    });

    // 3. Normalize Correct Option ID
    let correctOptionId = String(q.correctOptionId || q.correctOption || q.correct_option || q.answer || q.correctAnswer || q.correct_answer || "").toLowerCase().trim();
    if (correctOptionId.length > 1) {
      const matchedOpt = normalizedOptions.find(o => o.text.toLowerCase() === correctOptionId.toLowerCase());
      if (matchedOpt) {
        correctOptionId = matchedOpt.id;
      } else {
        correctOptionId = correctOptionId.charAt(0);
      }
    }

    // 4. Normalize Explanation
    const explanation = q.explanation || q.desc || q.description || q.rationale || q.reason || "UPSC Academic Explanation.";

    return {
      questionText,
      options: normalizedOptions,
      correctOptionId,
      explanation
    };
  }).filter(q => q && q.questionText && q.options.length > 0);
}

export async function POST(req: Request) {
  try {
    let buffer: Buffer;
    let languageOption = "English";

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const json = await req.json();
      if (!json.pdfBase64) return NextResponse.json({ error: "Missing pdfBase64." }, { status: 400 });
      buffer = Buffer.from(json.pdfBase64, "base64");
      if (json.language) languageOption = json.language;
    } else {
      const formData = await req.formData();
      const file = formData.get("pdf") as File | null;
      if (formData.has("language")) languageOption = formData.get("language") as string;
      if (!file) return NextResponse.json({ error: "Missing PDF." }, { status: 400 });
      buffer = Buffer.from(await file.arrayBuffer());
    }
    
    const pdfHash = crypto.createHash('sha256').update(buffer).digest('hex');

    const { adminDb } = await import("@/lib/firebase-admin");
    const cacheSnap = await adminDb.collection('global_cache_pdfs').doc(pdfHash).get();
    if (cacheSnap.exists) return NextResponse.json({ results: cacheSnap.data()?.results });

    const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    const genAI = new GoogleGenerativeAI(googleKey!);
    const model = genAI.getGenerativeModel({ 
        model: "gemini-2.5-flash",
        generationConfig: { responseMimeType: "application/json" }
    });

    // Convert raw PDF buffer to Gemini-compatible inline generative part
    const pdfPart = bufferToGenerativePart(buffer, "application/pdf");

    const prompt = `You are an expert UPSC instructor. I have uploaded a PDF document.
Your task is to analyze this PDF document and extract or generate Multiple-Choice Questions (MCQs) based on its contents.
Language: ${languageOption}.

You MUST strictly output a valid, parsable JSON Array matching this exact schema:
[
  {
    "questionText": "Question text goes here...",
    "options": [
      { "id": "a", "text": "Text for Option A" },
      { "id": "b", "text": "Text for Option B" },
      { "id": "c", "text": "Text for Option C" },
      { "id": "d", "text": "Text for Option D" }
    ],
    "correctOptionId": "a",
    "explanation": "Detailed, highly educational UPSC deep dive explanation explaining why the correct option is right and why others are wrong."
  }
]

Persona Rules:
1. Scan the document for pre-existing multiple-choice questions (MCQs). If you find pre-existing MCQs in the PDF, extract them exactly as written.
2. If the document does NOT contain pre-existing MCQs (e.g., it is a textbook chapter, study notes, or an article), you MUST dynamically generate 10 highly challenging, conceptual UPSC Prelims-style MCQs based strictly on the factual and analytical concepts presented in the text.
3. For each question (whether extracted or generated), formulate exactly 4 distinct options (a, b, c, d), specify the correctOptionId, and write a comprehensive, highly educational UPSC academic explanation.
4. Ensure the output is strictly a JSON array matching the schema, with absolutely no surrounding introductory or explanatory text.`;

    console.log(`Executing Gemini 2.5 Multimodal MCQ Extraction from PDF buffer...`);
    const result = await model.generateContent([prompt, pdfPart]);
    const response = await result.response;
    const aiText = response.text();

    let parsedData: any = null;
    try {
        parsedData = JSON.parse(aiText.replace(/```json/g, '').replace(/```/g, '').trim());
    } catch (err) {
        const match = aiText.match(/\[[\s\S]*\]/) || aiText.match(/\{[\s\S]*\}/);
        parsedData = match ? JSON.parse(match[0]) : null;
    }

    let finalResults: any[] = [];
    if (Array.isArray(parsedData)) {
       finalResults = parsedData;
    } else if (parsedData && typeof parsedData === 'object') {
       // Search for the first array in the object (handles {"questions": [...]}, {"mcqs": [...]}, etc.)
       const foundArray = Object.values(parsedData).find(val => Array.isArray(val));
       finalResults = Array.isArray(foundArray) ? foundArray : [];
    }

    // Run resilient normalization to clean up any keys or format variations
    finalResults = normalizeQuestions(finalResults);

    if (finalResults.length < 1) {
      console.warn("Failed to find MCQs. Raw AI response snippet:", aiText.substring(0, 1000));
      return NextResponse.json({ 
        error: `No multiple-choice questions (MCQs) could be found or extracted from this PDF. Please ensure the document actually contains MCQs.\n\nModel Response Snippet: "${aiText.substring(0, 300)}..."` 
      }, { status: 400 });
    }
    
    await adminDb.collection('global_cache_pdfs').doc(pdfHash).set({ results: finalResults, hash: pdfHash });
    return NextResponse.json({ results: finalResults });

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
