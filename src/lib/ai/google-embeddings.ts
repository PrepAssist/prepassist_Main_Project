

/**
 * Validating Native Google Engine Connectivity dynamically to bypass ES6 hoisting limits.
 */

/**
 * Generates a 768-dimension vector using text-embedding-004.
 * Prepend a task-specific instruction to optimize for UPSC academic context.
 */
export async function generateUPSCIdentity(text: string): Promise<number[]> {
  try {
    const openrouterKey = process.env.OPENROUTER_API_KEY || "";
    if (openrouterKey) {
      try {
        const orResp = await fetch("https://openrouter.ai/api/v1/embeddings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${openrouterKey}`
          },
          body: JSON.stringify({
            model: "text-embedding-3-small",
            input: text
          })
        });
        if (orResp.ok) {
          const orData = await orResp.json();
          const vals = orData?.data?.[0]?.embedding;
          if (vals && Array.isArray(vals)) {
            return vals;
          }
        }
      } catch (orErr) {
        console.warn("OpenRouter embedding fallback warning:", orErr);
      }
    }

    const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
    if (!apiKey) {
      throw new Error("Missing API Credentials for embedding generation.");
    }

    const taskText = `Represent this UPSC academic sentence for retrieval: ${text}`;
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "models/text-embedding-004",
        content: { parts: [{ text: taskText }] }
      })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error("Direct Embedding API Error:", errorBody);
      throw new Error(`Native Embedding Fetch Failed: ${errorBody.substring(0, 100)}`);
    }

    const data = await response.json();
    const embeddingValues = data.embedding?.values;

    if (!embeddingValues) {
      throw new Error("No vector sequences extracted natively.");
    }

    return embeddingValues;
  } catch (error: any) {
    console.error("Vectorization Semantic Error:", error);
    throw new Error("Failed to generate vector semantic signature.");
  }
}
