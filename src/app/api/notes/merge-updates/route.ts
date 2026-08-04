import { NextResponse } from "next/server";
import { marked } from "marked";
import { cleanPythonDictOrJsonToMarkdown } from "@/lib/normalize-content";
import { getNotesMergePrompt } from "@/lib/constants/prompts";

export async function POST(req: Request) {
  try {
    const { existingContent, updates } = await req.json();

    if (!existingContent || !updates || updates.length === 0) {
      return NextResponse.json({ error: "Missing explicitly required notes or updates array structurally." }, { status: 400 });
    }

    if (!process.env.OPENROUTER_API_KEY) {
      throw new Error("Missing OpenRouter framework API Key natively.");
    }

    const updatesString = updates.map((u: any, i: number) => `Update ${i + 1} (${u.date} - ${u.source}): ${u.title}\n${u.excerpt}`).join('\n\n');

    const prompt = getNotesMergePrompt(existingContent, updatesString);

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "openai/gpt-4o-mini",
        max_tokens: 3500,
        temperature: 0.3,
        messages: [{ role: "user", content: prompt }]
      })
    });

    if (!res.ok) throw new Error(`OpenRouter processing API failed gracefully.`);

    const aiData = await res.json();
    let mergedMarkdown = aiData.choices?.[0]?.message?.content || "";

    // Auto-strip accidental nested markdown wrappings explicitly
    mergedMarkdown = mergedMarkdown.replace(/^```[a-z]*\s*/i, '').replace(/```$/, '').trim();
    mergedMarkdown = cleanPythonDictOrJsonToMarkdown(mergedMarkdown);

    // Convert markdown → HTML so it is always stored as consistent HTML in Firebase
    // This ensures the note viewer (which uses dangerouslySetInnerHTML) renders it correctly
    const mergedText = marked.parse(mergedMarkdown) as string;

    return NextResponse.json({ mergedText });

  } catch (err: any) {
    console.error("AI Target Merge Pipeline Crash:", err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
