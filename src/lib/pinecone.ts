import { Pinecone } from '@pinecone-database/pinecone';

const apiKey = process.env.PINECONE_API_KEY;

if (!apiKey) {
  console.warn("PINECONE_API_KEY is missing. Check your .env file.");
}

export const pinecone = new Pinecone({
  apiKey: apiKey || '',
});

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
