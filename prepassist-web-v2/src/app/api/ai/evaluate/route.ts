import { NextResponse } from "next/server";
import OpenAI from "openai";

const openai = new OpenAI({
  baseURL: process.env.OPENROUTER_API_KEY ? "https://openrouter.ai/api/v1" : undefined,
  apiKey: process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || "dummy",
});

// We default to a strong model for evaluation
const MODEL = "gpt-4o";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { paper, question, imageBase64, mimeType, answerText } = body ?? {};
    
    const hasImage = typeof imageBase64 === "string" && imageBase64.length > 0;
    const hasText = typeof answerText === "string" && answerText.trim().length > 0;

    if (!hasImage && !hasText) {
      return NextResponse.json({ error: "Either imageBase64 or answerText is required" }, { status: 400 });
    }

    const system = [
      hasImage
        ? "You are a senior UPSC Mains examiner. Grade the aspirant's handwritten answer captured in the photo."
        : "You are a senior UPSC Mains examiner. Grade the aspirant's typed answer provided below.",
      "Return STRICT JSON ONLY (no prose, no markdown fences) matching this TypeScript type:",
      "{",
      "  totalScore: number, // out of 50",
      "  band: 'Below Average' | 'Average' | 'Good' | 'Very Good' | 'Excellent',",
      "  rubric: { name: 'Structure'|'Content'|'Relevance'|'Presentation'|'Value Addition', score: number /* /10 */, maxScore: 10, comment: string }[],",
      "  strengths: string[], // 2-4 bullets",
      "  improvements: string[], // 3-5 bullets, actionable",
      "  rankerInsight: string, // 1-2 sentences a topper would add",
      "  modelIntro: string, // a 2-3 sentence improved opening paragraph",
      "}",
      "Be honest, specific, and tie comments to the actual answer content.",
    ].join("\n");

    const userText = [
      `Paper: ${paper ?? "GS"}`,
      question
        ? `Question: ${question}`
        : "Infer the question from the answer.",
      hasText ? `Answer:\n${(answerText as string).trim()}` : "Grade the attached handwritten response.",
    ].join("\n");

    const userContent: any = hasImage
      ? [
          { type: "text", text: userText },
          {
            type: "image_url",
            image_url: {
              url: `data:${typeof mimeType === "string" && mimeType ? mimeType : "image/jpeg"};base64,${imageBase64}`,
            },
          },
        ]
      : userText;

    const response = await openai.chat.completions.create({
      model: MODEL,
      max_tokens: 1800,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: userContent },
      ],
    });

    const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {};
    }
    
    return NextResponse.json({ evaluation: parsed });
  } catch (err: any) {
    console.error("Evaluate failed:", err);
    return NextResponse.json({ error: "evaluate_failed", details: err.message }, { status: 500 });
  }
}
