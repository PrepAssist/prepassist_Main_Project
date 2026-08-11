import { NextResponse } from 'next/server';
import { cleanPythonDictOrJsonToMarkdown } from '@/lib/normalize-content';
import { getNotesGenerationPrompt } from '@/lib/constants/prompts';
import { getExtractorApiUrl } from '@/lib/extractor-url';

export async function POST(req: Request) {
  try {
    const { topic, subject, top_k, userId } = await req.json();

    if (!topic) {
      return NextResponse.json({ error: "No topic provided" }, { status: 400 });
    }

    // Try Extractor LangChain Notes Generation Pipeline
    try {
      const apiUrl = getExtractorApiUrl();
      const authHeader = req.headers.get("Authorization");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authHeader) headers["Authorization"] = authHeader;

      const backendResponse = await fetch(`${apiUrl}/api/notes/generate`, {
        method: "POST",
        headers,
        body: JSON.stringify({ topic, subject, userId, top_k: top_k || 5 })
      });

      if (backendResponse.ok) {
        const data = await backendResponse.json();
        if (data.markdownContext) {
          return NextResponse.json({
            title: data.title || topic,
            markdownContext: data.markdownContext
          });
        }
      }
    } catch (extractorErr) {
      console.warn("Extractor LangChain Generation Pipeline unreachable, falling back to direct route:", extractorErr);
    }

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) {
      console.warn("No OpenRouter API key found. Returning mock RAG notes.");
      return NextResponse.json({
        title: topic,
        markdownContext: `# ${topic}\n\n## Introduction\nThese are dynamically generated notes serving as a highly optimized fallback. True RAG extraction from the Web or Vector DBs will populate here when the API is verified.\n\n### Key Supreme Court Judgments\n- Kesavananda Bharati case (1973) - Basic Structure Doctrine\n- Minerva Mills (1980)\n\n### Contemporary Metrics\n- Ensure mapping of constitutional benchmarks to present day administrative scenarios.\n\n### Conclusion\nA synthesized path forward emphasizing cooperative federalism and judicial accountability.`,
      });
    }

    // --- PHASE 1 & 2: RAG EMBEDDING & RETRIEVAL ---
    let contextPassages = "";
    try {
      // 1. Generate Semantic Embedding Vector of the User's Topic using Google Embeddings
      const { generateUPSCIdentity } = await import('@/lib/ai/google-embeddings');
      const queryVector = await generateUPSCIdentity(topic);

      // 2. Perform Pinecone Similarity Search (Strictly filtered by userId if provided)
      const { pinecone } = await import('@/lib/pinecone');
      const index = pinecone.index('cloud-vault');
      const pineconeFilter: Record<string, any> = {};
      if (userId) {
        pineconeFilter.userId = { $eq: userId };
      }

      const searchResults = await index.query({
        vector: queryVector,
        topK: top_k || 5,
        includeMetadata: true,
        filter: Object.keys(pineconeFilter).length > 0 ? pineconeFilter : undefined
      });

      const matches = (searchResults.matches || []).filter(m => (m.score || 0) >= 0.60);
      if (matches && matches.length > 0) {
        contextPassages = matches.map((d: any) => d.metadata?.content).join("\n\n---\n\n");
      }
    } catch (e) {
      console.warn("RAG Context Extraction Pipeline failed. Defaulting to Generative Fallback.");
    }

    // --- PHASE 3: AUGMENTED GENERATION ---
    const prompt = getNotesGenerationPrompt(topic, contextPassages);

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openRouterKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "openai/gpt-4o",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.7
      })
    });

    if (!response.ok) throw new Error(`API responded with ${response.status}`);

    const data = await response.json();
    let resultText = data.choices[0]?.message?.content || "";

    if (resultText?.startsWith("```markdown")) {
      resultText = resultText.replace("```markdown", "").replace(/```$/, "").trim();
    } else if (resultText?.startsWith("```")) {
      resultText = resultText.replace("```", "").replace(/```$/, "").trim();
    }

    resultText = cleanPythonDictOrJsonToMarkdown(resultText);

    return NextResponse.json({ title: topic, markdownContext: resultText.trim() });
  } catch (error) {
    console.error("Notes Generation Error:", error);
    return NextResponse.json({ error: "Failed to generate notes." }, { status: 500 });
  }
}

