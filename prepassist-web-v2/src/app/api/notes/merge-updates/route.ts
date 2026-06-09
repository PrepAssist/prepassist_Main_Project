import { NextResponse } from "next/server";
import { marked } from "marked";

export async function POST(req: Request) {
  try {
    const { existingContent, updates } = await req.json();

    if (!existingContent || !updates || updates.length === 0) {
      return NextResponse.json({ error: "Missing explicitly required notes or updates array structurally." }, { status: 400 });
    }

    if (!process.env.OPENROUTER_API_KEY) {
      throw new Error("Missing OpenRouter framework API Key natively.");
    }

    const updatesString = updates.map((u: any, i: number) => `Update ${i+1} (${u.date} - ${u.source}): ${u.title}\n${u.excerpt}`).join('\n\n');

    const prompt = `You are a hyper-intelligent UPSC Civil Services exam mentor specializing exclusively in synthesizing robust conceptual structures.

Your objective is to seamlessly MERGE and SUMMARIZE new global current affairs updates strictly into the user's existing core Notes, explicitly retaining all foundational information securely.

### Existing Core Notes:
${existingContent}

### Newly Detected Constraints (Global Updates):
${updatesString}

INSTRUCTIONS:
1. Meticulously synthesize all provided updates (Global News & Vault Data) into the existing notes.
2. If the existing notes have logical sections (e.g., ### Headers), interweave new updates into their corresponding sections based on context.
3. If an update introduces a new dimension, create a professional "### Contemporary Context" or specific sub-header to house it.
4. Prioritize factual density and academic depth; bold key terms and use clean bullet points for readability.
5. Ensure the final document flows as a single, cohesive, and deeply exhaustive study manual.
6. Explicitly retain the student's original foundational information; do not summarize the original notes away.
7. At the very end of the document, add a "### Sources Integrated" section listing the title, date, and source of each update you merged.
8. OUTPUT STRICTLY THE RAW MARKDOWN TEXT. NO INTRODUCTIONS, NO CODE BLOCKS, NO CONVERSATIONAL CHATTER.`;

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

    // Convert markdown → HTML so it is always stored as consistent HTML in Firebase
    // This ensures the note viewer (which uses dangerouslySetInnerHTML) renders it correctly
    const mergedText = marked.parse(mergedMarkdown) as string;

    return NextResponse.json({ mergedText });

  } catch (err: any) {
    console.error("AI Target Merge Pipeline Crash:", err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
