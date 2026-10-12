import { NextResponse } from 'next/server';
import { cleanPythonDictOrJsonToMarkdown } from '@/lib/normalize-content';
import { getNotesGenerationPrompt } from '@/lib/constants/prompts';
import { getExtractorApiUrl } from '@/lib/extractor-url';
import crypto from 'crypto';

// ─── BFF In-Memory KV Cache for Notes Generation ──────────────────────────────
// Cache key: SHA-256(userId : subject : topic)
// Strictly user-isolated — two different users with the same topic get
// independent cache entries because userId is part of the key.
// TTL: 2 hours. LRU eviction at 1,000 entries (20% oldest pruned).
// IMPORTANT: Only successful generations with non-empty markdownContext are
// stored. Errors and empty fallbacks are never cached.
// ──────────────────────────────────────────────────────────────────────────────

interface NotesGenCacheEntry {
  data: { title: string; markdownContext: string; [key: string]: any };
  createdAt: number;
  expiresAt: number;
}

const notesGenKVCache = new Map<string, NotesGenCacheEntry>();
const NOTES_GEN_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const NOTES_GEN_MAX_ENTRIES = 1000;

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

function computeNotesGenKey(topic: string, subject?: string | null, userId?: string | null): string {
  const t = (topic || '').trim().toLowerCase();
  const s = (subject || 'general').trim().toLowerCase();
  const u = (userId || 'anonymous').trim().toLowerCase();
  return crypto.createHash('sha256').update(`${u}:${s}:${t}`).digest('hex');
}

export async function POST(req: Request) {
  try {
    const { topic, subject, top_k, userId } = await req.json();

    if (!topic) {
      return NextResponse.json({ error: "No topic provided" }, { status: 400 });
    }

    if (!userId) {
      return NextResponse.json({ error: "Authentication required to query database." }, { status: 401 });
    }

    // ── Subscription Tier Check: Reserved for Pro & Ultimate accounts ────────
    try {
      const { adminDb } = await import('@/lib/firebase-admin');
      if (adminDb) {
        const userDoc = await adminDb.collection("users").doc(userId).get();
        if (!userDoc.exists) {
          return NextResponse.json(
            { error: "Query Database is locked. UPSC Pro or Ultimate subscription required." },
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
            { error: "Query Database is locked. UPSC Pro or Ultimate subscription required." },
            { status: 403 }
          );
        }
      }
    } catch (authErr) {
      console.warn("User tier verification error in notes generate API:", authErr);
    }

    // ── Tier 1: BFF KV Cache Hit ──────────────────────────────────────────────
    const cacheKey = computeNotesGenKey(topic, subject, userId);
    const cached = notesGenKVCache.get(cacheKey);
    const now = Date.now();

    if (cached && now < cached.expiresAt) {
      return NextResponse.json(
        { ...cached.data, kv_cache_hit: true },
        { headers: { 'X-Cache': 'HIT', 'X-Cache-TTL': String(cached.expiresAt - now) } }
      );
    }

    // ── Tier 2: Extractor LangChain Notes Generation Pipeline ─────────────────
    // The Extractor also has its own 24-hour in-process KV cache so the second
    // cache tier will handle repeated calls even after a Next.js server restart.
    let result: { title: string; markdownContext: string; [key: string]: any } | null = null;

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
          result = { title: data.title || topic, markdownContext: data.markdownContext, kv_cache_hit: false };
        }
      }
    } catch (extractorErr) {
      console.warn("Extractor LangChain Generation Pipeline unreachable, falling back to direct route:", extractorErr);
    }

    // ── Tier 3: Direct OpenRouter Fallback (if Extractor is unreachable) ─────
    if (!result) {
      const openRouterKey = process.env.OPENROUTER_API_KEY;
      if (!openRouterKey) {
        console.warn("No OpenRouter API key found. Returning mock RAG notes.");
        return NextResponse.json({
          title: topic,
          markdownContext: `# ${topic}\n\n## Introduction\nThese are dynamically generated notes serving as a highly optimized fallback. True RAG extraction from the Web or Vector DBs will populate here when the API is verified.\n\n### Key Supreme Court Judgments\n- Kesavananda Bharati case (1973) - Basic Structure Doctrine\n- Minerva Mills (1980)\n\n### Contemporary Metrics\n- Ensure mapping of constitutional benchmarks to present day administrative scenarios.\n\n### Conclusion\nA synthesized path forward emphasizing cooperative federalism and judicial accountability.`,
          kv_cache_hit: false
        });
      }

      // --- PHASE 1 & 2: RAG EMBEDDING & RETRIEVAL ---
      let contextPassages = "";
      try {
        const { generateUPSCIdentity } = await import('@/lib/ai/google-embeddings');
        const queryVector = await generateUPSCIdentity(topic);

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
      result = { title: topic, markdownContext: resultText.trim(), kv_cache_hit: false };
    }

    // ── Store in BFF KV Cache (only if valid, non-empty result) ──────────────
    if (result && result.markdownContext && result.markdownContext.trim().length > 100) {
      if (notesGenKVCache.size >= NOTES_GEN_MAX_ENTRIES) {
        // LRU eviction: prune oldest 20%
        const keys = Array.from(notesGenKVCache.keys());
        const sorted = keys.sort((a, b) => (notesGenKVCache.get(a)!.createdAt) - (notesGenKVCache.get(b)!.createdAt));
        for (let i = 0; i < Math.floor(NOTES_GEN_MAX_ENTRIES * 0.2); i++) {
          notesGenKVCache.delete(sorted[i]);
        }
      }
      const writeTime = Date.now();
      notesGenKVCache.set(cacheKey, { data: result, createdAt: writeTime, expiresAt: writeTime + NOTES_GEN_CACHE_TTL_MS });
    }

    return NextResponse.json(result, { headers: { 'X-Cache': 'MISS' } });

  } catch (error) {
    console.error("Notes Generation Error:", error);
    return NextResponse.json({ error: "Failed to generate notes." }, { status: 500 });
  }
}
