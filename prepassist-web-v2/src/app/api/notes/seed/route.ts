import { NextResponse } from 'next/server';


export async function POST(req: Request) {
  try {
    const { text, sourceName } = await req.json();
    if (!text) return NextResponse.json({ error: "No text payload provided" }, { status: 400 });

    const openRouterKey = process.env.OPENROUTER_API_KEY;
    if (!openRouterKey) throw new Error("Missing OpenRouter Key for Embeddings");

    // 1. Mathematically map the textual context into semantic arrays natively.
    const { generateUPSCIdentity } = await import('@/lib/ai/google-embeddings');
    const vector = await generateUPSCIdentity(text);

    // 2. Inject Context string and its semantic vector explicitly into the Pinecone Vault
    const { pinecone } = await import('@/lib/pinecone');
    const index = pinecone.index('reference-materials');
    await index.upsert({ records: [{
        id: crypto.randomUUID(),
        values: vector,
        metadata: {
            content: text,
            source: sourceName || "Direct RAG Inject",
            timestamp: new Date().toISOString(),
            type: 'knowledge_base'
        }
    }]});

    return NextResponse.json({ success: true, message: "Fact securely vectorized and stored in Pinecone Vault." });
  } catch (error: any) {
    console.error("Vector Seeding API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
