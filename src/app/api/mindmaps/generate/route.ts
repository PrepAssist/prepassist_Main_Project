import { NextResponse } from 'next/server';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { topic } = await req.json();

    if (!topic) {
      return NextResponse.json({ error: "No topic provided" }, { status: 400 });
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) {
      return NextResponse.json({
        mapData: {
          title: topic,
          children: [
            { title: "Mock Data (API Key missing)" },
            { title: "Configure OPENROUTER_API_KEY in .env" }
          ]
        }
      });
    }

    const prompt = `You are an expert educational AI designed to generate deep, conceptual mindmaps for UPSC Civil Services aspirants.
Your task is to generate a comprehensive structural breakdown of the topic: "${topic}".

You MUST return the output ONLY as a valid JSON object matching this exact TypeScript interface:
interface MindmapNode {
  title: string;
  children?: MindmapNode[];
}

Requirements:
1. The root node's title should be the main topic.
2. It should have 3 to 6 main branches (children).
3. Each main branch should have its own sub-branches (depth 2 or 3).
4. Keep titles concise (max 5-7 words per node).
5. Output ONLY RAW JSON. Do NOT wrap it in \`\`\`json markdown blocks. Do NOT include any conversational text.`;

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openRouterKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "openai/gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3
      })
    });

    if (!response.ok) {
      throw new Error(`API responded with ${response.status}`);
    }

    const data = await response.json();
    let resultText = data.choices[0]?.message?.content || "";

    // Clean up potential markdown formatting from the response
    if (resultText.startsWith("```json")) {
      resultText = resultText.replace(/^```json/, "").replace(/```$/, "").trim();
    } else if (resultText.startsWith("```")) {
      resultText = resultText.replace(/^```/, "").replace(/```$/, "").trim();
    }

    let mapData;
    try {
      mapData = JSON.parse(resultText);
    } catch (parseError) {
      console.error("Failed to parse LLM mindmap output:", resultText);
      throw new Error("Invalid JSON returned by LLM.");
    }

    return NextResponse.json({ mapData });

  } catch (error: any) {
    console.error("Mindmap Generation Error:", error);
    return NextResponse.json({ error: error.message || "Failed to generate mindmap." }, { status: 500 });
  }
}
