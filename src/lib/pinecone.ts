import { Pinecone } from '@pinecone-database/pinecone';

let instance: Pinecone | null = null;

// Use a Proxy to lazily initialize Pinecone on the very first method call (e.g. pinecone.index())
export const pinecone = new Proxy({}, {
  get: (target, prop) => {
    if (!instance) {
      const apiKey = process.env.PINECONE_API_KEY;
      if (!apiKey) {
        throw new Error("FATAL EXCEPTION: PINECONE_API_KEY is completely missing in Vercel Environment Variables! Please add it and redeploy.");
      }
      try {
        // Strip quotes just in case the user pasted them
        const cleanKey = apiKey.replace(/^["']|["']$/g, '').trim();
        instance = new Pinecone({ apiKey: cleanKey });
      } catch (e: any) {
        throw new Error(`FATAL EXCEPTION: Pinecone SDK crashed during initialization on Vercel: ${e.message}`);
      }
    }
    return (instance as any)[prop];
  }
}) as Pinecone;

/**
 * Searches for relevant academic context in Pinecone index.
 */
export async function searchPinecone(indexName: string, vector: number[], limit: number = 3) {
  try {
    const index = pinecone.index(indexName);
    const results = await index.query({
      vector: vector,
      topK: limit,
      includeMetadata: true,
    });
    return results.matches;
  } catch (error) {
    console.error(`Pinecone search error in ${indexName}:`, error);
    return [];
  }
}
