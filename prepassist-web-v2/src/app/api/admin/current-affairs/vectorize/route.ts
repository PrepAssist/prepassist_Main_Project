import { NextResponse } from 'next/server';
import { generateUPSCIdentity } from '@/lib/ai/google-embeddings';
import { pinecone } from '@/lib/pinecone';

export const maxDuration = 300; // Allow 5 minutes for vectorizing multiple affairs

export async function POST(req: Request) {
  try {
    const { affairs } = await req.json();

    if (!affairs || !Array.isArray(affairs) || affairs.length === 0) {
      return NextResponse.json({ error: "No affairs provided for vectorization" }, { status: 400 });
    }

    const index = pinecone.index('current-affairs');
    const vectorsToUpsert = [];

    for (const affair of affairs) {
      if (!affair.id) continue;

      const textToEmbed = `${affair.title}\n${(affair.content || "").substring(0, 5000)}`;
      
      try {
        const vector = await generateUPSCIdentity(textToEmbed);
        
        if (vector && vector.length === 3072) {
          vectorsToUpsert.push({
            id: affair.id,
            values: vector,
            metadata: {
              title: affair.title || "Global Update",
              source: affair.source || "Current Affairs",
              content: (affair.content || "").substring(0, 5000),
              publish_date: affair.publishDate || new Date().toISOString()
            }
          });
        }
      } catch (e) {
        console.error(`Failed to vectorize affair ${affair.id}:`, e);
      }
    }

    if (vectorsToUpsert.length > 0) {
      const batchSize = 50;
      for (let i = 0; i < vectorsToUpsert.length; i += batchSize) {
        const batch = vectorsToUpsert.slice(i, i + batchSize);
        await index.upsert({ records: batch });
      }
    }

    return NextResponse.json({ success: true, processed: vectorsToUpsert.length });

  } catch (error: any) {
    console.error("Vectorize API Error:", error);
    return NextResponse.json({ error: error.message || "Failed to vectorize affairs" }, { status: 500 });
  }
}
