// ============================================================================
// src/lib/ai/google-embeddings.ts  (CORRECTED — dimension consistency)
// ----------------------------------------------------------------------------
// The original docstring claimed 768 dims (text-embedding-004) while the code
// forced 3072 (gemini-embedding-2). That inconsistency is why the current-affairs
// vectorize route (which guards on `vector.length === 768`) silently upserts
// nothing, and why any 768-dim index rejects/mismatches these vectors.
//
// Decide ONE dimension for your whole system and make every index match it:
//   - EMBED_DIM must equal the dimension your Pinecone indexes were created with.
//   - If your indexes are 3072, keep 3072. If 768, set EMBED_DIM = 768.
// Then update the `=== 768` guard in current-affairs/vectorize/route.ts to
// `=== EMBED_DIM` (or just remove the guard).
// ============================================================================

export const EMBED_DIM = Number(process.env.EMBED_DIM || 3072);

/**
 * Generates an EMBED_DIM-dimension embedding with gemini-embedding-2.
 * A retrieval-task instruction is prepended to bias the vector toward
 * semantic/topical similarity for UPSC academic content.
 */
export async function generateUPSCIdentity(text: string): Promise<number[]> {
  try {
    const apiKey =
      process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
    if (!apiKey) {
      throw new Error("Missing Google API credentials for embeddings.");
    }

    const taskText = `Represent this UPSC academic passage for retrieval: ${text}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "models/gemini-embedding-2",
          content: { parts: [{ text: taskText }] },
          outputDimensionality: EMBED_DIM,
        }),
      }
    );

    if (!response.ok) {
      const errorBody = await response.text();
      console.error("Embedding API error:", errorBody);
      throw new Error(`Embedding fetch failed: ${errorBody.substring(0, 120)}`);
    }

    const data = await response.json();
    const values: number[] | undefined = data.embedding?.values;

    if (!values || values.length !== EMBED_DIM) {
      throw new Error(
        `Embedding returned ${values?.length ?? 0} dims, expected ${EMBED_DIM}.`
      );
    }

    return values;
  } catch (error: any) {
    console.error("Vectorization error:", error?.message);
    throw new Error("Failed to generate vector embedding.");
  }
}
