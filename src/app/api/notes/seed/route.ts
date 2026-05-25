import { NextResponse } from 'next/server';
import { qdrant, ensureCollection } from "@/lib/qdrant";
import { generateUPSCIdentity } from "@/lib/ai/google-embeddings";
import crypto from 'crypto';


export async function POST(req: Request) {
  try {
    const { text, sourceName } = await req.json();
    if (!text) return NextResponse.json({ error: "No text payload provided" }, { status: 400 });

    // Ensure Collection exists (3072d for Google text-embedding-004)
    const COLLECTION_NAME = "knowledge_base";
    await ensureCollection(COLLECTION_NAME, 3072);

    // 1. Mathematically map the textual context into Float(3072) Arrays natively.
    const vector = await generateUPSCIdentity(text);

    // 2. Inject Context string and its semantic vector explicitly into the Qdrant Vault
    await qdrant.upsert(COLLECTION_NAME, {
        wait: true,
        points: [
            {
                id: crypto.randomUUID(),
                vector: vector,
                payload: {
                    content: text,
                    source: sourceName || "Direct RAG Inject",
                    timestamp: new Date().toISOString()
                }
            }
        ]
    });

    return NextResponse.json({ success: true, message: "Fact securely vectorized and stored in Qdrant Vault." });


  } catch (error: any) {
    console.error("Vector Seeding API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
