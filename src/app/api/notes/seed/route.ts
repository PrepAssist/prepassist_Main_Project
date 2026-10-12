import { NextResponse } from 'next/server';


export async function POST(req: Request) {
  try {
    const body = await req.json();
    const text = body.text || body.content;
    const sourceName = body.sourceName || body.source;
    const userId = body.userId;

    if (!text) return NextResponse.json({ error: "No text payload provided" }, { status: 400 });

    if (!userId) {
      return NextResponse.json({ error: "Authentication required to seed vector database." }, { status: 401 });
    }

    // ── Subscription Tier Check: Reserved for Pro & Ultimate accounts ────────
    try {
      const { adminDb } = await import('@/lib/firebase-admin');
      if (adminDb) {
        const userDoc = await adminDb.collection("users").doc(userId).get();
        if (!userDoc.exists) {
          return NextResponse.json(
            { error: "Vector Seeding is locked. UPSC Pro or Ultimate subscription required." },
            { status: 403 }
          );
        }
        const profile = userDoc.data();
        const userTier = (profile?.tier || 'free').toLowerCase();
        const granted =
          userTier === 'pro' ||
          userTier === 'ultimate' ||
          userTier === 'premium' ||
          !!profile?.hasCloudNotes ||
          !!profile?.isUnlimitedStorage;

        if (!granted) {
          return NextResponse.json(
            { error: "Vector Seeding is locked. UPSC Pro or Ultimate subscription required." },
            { status: 403 }
          );
        }
      }
    } catch (authErr) {
      console.warn("User tier verification error in notes seed API:", authErr);
    }

    // 1. Try Extractor Microservice first
    try {
      const { getExtractorApiUrl } = await import('@/lib/extractor-url');
      const apiUrl = getExtractorApiUrl();
      const authHeader = req.headers.get("Authorization");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authHeader) headers["Authorization"] = authHeader;

      const backendResponse = await fetch(`${apiUrl}/api/notes/seed`, {
        method: "POST",
        headers,
        body: JSON.stringify({ content: text, source: sourceName, userId })
      });

      if (backendResponse.ok) {
        const data = await backendResponse.json();
        return NextResponse.json(data);
      }
    } catch (extErr) {
      console.warn("Extractor seed route unavailable, using fallback:", extErr);
    }

    // 2. Direct Fallback: Mathematically map the textual context into semantic arrays natively.
    const { generateUPSCIdentity } = await import('@/lib/ai/google-embeddings');
    const vector = await generateUPSCIdentity(text);

    // 3. Inject Context string and its semantic vector explicitly into the Pinecone cloud-vault
    const { pinecone } = await import('@/lib/pinecone');
    const index = pinecone.index('cloud-vault');
    await index.upsert({ records: [{
        id: crypto.randomUUID(),
        values: vector,
        metadata: {
            content: text,
            source: sourceName || "Direct RAG Inject",
            timestamp: new Date().toISOString(),
            type: 'knowledge_base',
            userId: userId || 'anonymous'
        }
    }]});

    return NextResponse.json({ success: true, message: "Fact securely vectorized and stored in Pinecone Vault." });
  } catch (error: any) {
    console.error("Vector Seeding API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
