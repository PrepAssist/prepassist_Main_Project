import { NextResponse } from "next/server";
import { marked } from "marked";
import { cleanPythonDictOrJsonToMarkdown, sanitizeXrayMarkdown } from "@/lib/normalize-content";
import { getNotesMergePrompt } from "@/lib/constants/prompts";
import { getExtractorApiUrl } from "@/lib/extractor-url";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { existingContent, updates } = await req.json();

    if (!existingContent || !updates || updates.length === 0) {
      return NextResponse.json({ error: "Missing explicitly required notes or updates array structurally." }, { status: 400 });
    }

    // Try Extractor LangChain Notes Merge Pipeline
    try {
      const apiUrl = getExtractorApiUrl();
      const authHeader = req.headers.get("Authorization");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authHeader) headers["Authorization"] = authHeader;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 50000);

      const backendResponse = await fetch(`${apiUrl}/api/notes/merge-updates`, {
        method: "POST",
        headers,
        body: JSON.stringify({ existingContent, updates }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (backendResponse.ok) {
        const data = await backendResponse.json();
        if (data.mergedText) {
          const cleanedText = sanitizeXrayMarkdown(cleanPythonDictOrJsonToMarkdown(data.mergedText));
          return NextResponse.json({ mergedText: cleanedText });
        }
      }
    } catch (extractorErr) {
      console.warn("Extractor LangChain Merge Pipeline unreachable, falling back to direct OpenRouter:", extractorErr);
    }

    // Fallback if Extractor API is unavailable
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

    mergedMarkdown = mergedMarkdown.replace(/^```[a-z]*\s*/i, '').replace(/```$/, '').trim();
    mergedMarkdown = cleanPythonDictOrJsonToMarkdown(mergedMarkdown);
    const cleanedMarkdown = sanitizeXrayMarkdown(mergedMarkdown);

    const mergedText = marked.parse(cleanedMarkdown) as string;

    return NextResponse.json({ mergedText });

  } catch (err: any) {
    console.error("AI Target Merge Pipeline Crash:", err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

