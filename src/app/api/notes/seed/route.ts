import { NextResponse } from 'next/server';
import { generateUPSCIdentity } from "@/lib/ai/google-embeddings";
import crypto from 'crypto';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const text = body.text || body.content;
    const sourceName = body.sourceName || body.source;
    if (!text) return NextResponse.json({ error: "No text payload provided" }, { status: 400 });

    // 1. Mathematically map the textual context into Float(3072) Arrays natively.
    const vector = await generateUPSCIdentity(text);

    // 2. Inject Context string and its semantic vector explicitly into the Pinecone Vault
    const { pinecone } = await import('@/lib/pinecone');
    const index = pinecone.index('reference-materials');
    await index.upsert({
        records: [
            {
                id: crypto.randomUUID(),
                values: vector,
                metadata: {
                    content: text,
                    source: sourceName || "Direct RAG Inject",
                    timestamp: new Date().toISOString(),
                    type: 'knowledge_base'
                }
            }
        ]
    });

    return NextResponse.json({ success: true, message: "Fact securely vectorized and stored in Pinecone Vault." });

  } catch (error: any) {
    console.error("Vector Seeding API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
