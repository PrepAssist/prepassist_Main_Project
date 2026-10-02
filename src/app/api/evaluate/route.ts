import { NextResponse } from 'next/server';
import { getExtractorApiUrl } from '@/lib/extractor-url';
import crypto from 'crypto';

// ─── BFF In-Memory KV Cache for Mains Evaluation (Text Answers Only) ──────────
//
// WHY text-only caching:
//   - Text answers are deterministic: same text + same question = same evaluation.
//   - Image (handwritten) answers are never cached because every photograph has
//     different bytes (lighting, angle, compression) even for the same answer page.
//
// Cache key: SHA-256(questionContext : wordLimit : answerText : includeNotes : includeCurrentAffairs)
// This key is purely answer-content based — NOT userId — because the evaluation
// rubric only depends on the content, not who submitted it.
//
// TTL: 6 hours. LRU eviction at 500 entries (20% oldest pruned).
//
// IMPORTANT: Only successful, complete evaluations (non-empty score) are stored.
// Errors and incomplete responses are never cached.
//
// CREDIT NOTE: The cache check in this BFF route runs BEFORE credit deduction
// inside the page, but the page checks the cache via its own call path.
// The BFF itself does not deduct credits — that happens in the page client.
// However, the BFF adds X-Cache: HIT headers so the page can skip deduction.
// ──────────────────────────────────────────────────────────────────────────────

interface EvalCacheEntry {
  data: Record<string, any>;
  createdAt: number;
  expiresAt: number;
}

const evalKVCache = new Map<string, EvalCacheEntry>();
const EVAL_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const EVAL_MAX_ENTRIES = 500;

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

function computeEvalKey(
  questionContext: string,
  wordLimit: number,
  answerText: string,
  includeNotes: boolean,
  includeCurrentAffairs: boolean
): string {
  const q = (questionContext || '').trim().toLowerCase();
  const w = String(wordLimit || 250);
  const a = (answerText || '').trim().toLowerCase();
  const n = String(includeNotes || false);
  const ca = String(includeCurrentAffairs || false);
  return crypto.createHash('sha256').update(`${q}:${w}:${a}:${n}:${ca}`).digest('hex');
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      imageBase64,
      answerText,
      questionContext,
      wordLimit,
      includeNotes,
      includeCurrentAffairs
    } = body;

    const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 0;
    const hasText = typeof answerText === 'string' && answerText.trim().length > 0;

    if (!hasImage && !hasText) {
      return NextResponse.json({ error: "No answer provided" }, { status: 400 });
    }

    // ── KV Cache: Text answers only (images are never cached — non-deterministic bytes) ──
    if (hasText && !hasImage) {
      const cacheKey = computeEvalKey(
        questionContext,
        wordLimit,
        answerText,
        includeNotes,
        includeCurrentAffairs
      );

      const cached = evalKVCache.get(cacheKey);
      const now = Date.now();

      if (cached && now < cached.expiresAt) {
        console.log(`[Eval KV Cache] HIT for question="${(questionContext || '').substring(0, 60)}" (0ms LLM overhead)`);
        return NextResponse.json(
          { ...cached.data, kv_cache_hit: true },
          { headers: { 'X-Cache': 'HIT', 'X-Cache-TTL': String(cached.expiresAt - now) } }
        );
      }
    }

    // ── Forward to Extractor Evaluation Microservice ──────────────────────────
    const authHeader = req.headers.get("Authorization") || "Bearer development";
    const apiUrl = getExtractorApiUrl();

    const response = await fetch(`${apiUrl}/api/evaluate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader.startsWith("Bearer ") ? authHeader : `Bearer ${authHeader}`
      },
      body: JSON.stringify(body)
    });

    const responseData = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: responseData.detail || responseData.error || response.statusText },
        { status: response.status }
      );
    }

    // ── Store in KV Cache: only successful text-based evaluations ────────────
    if (hasText && !hasImage && responseData && !responseData.error) {
      const score = responseData.score ?? responseData.totalScore;
      if (score !== undefined && score !== null) {
        if (evalKVCache.size >= EVAL_MAX_ENTRIES) {
          // LRU eviction: prune oldest 20%
          const keys = Array.from(evalKVCache.keys());
          const sorted = keys.sort((a, b) => evalKVCache.get(a)!.createdAt - evalKVCache.get(b)!.createdAt);
          for (let i = 0; i < Math.floor(EVAL_MAX_ENTRIES * 0.2); i++) {
            evalKVCache.delete(sorted[i]);
          }
        }

        const cacheKey = computeEvalKey(
          questionContext,
          wordLimit,
          answerText,
          includeNotes,
          includeCurrentAffairs
        );
        const writeTime = Date.now();
        evalKVCache.set(cacheKey, {
          data: { ...responseData, kv_cache_hit: false },
          createdAt: writeTime,
          expiresAt: writeTime + EVAL_CACHE_TTL_MS
        });

        console.log(`[Eval KV Cache] STORED evaluation for question="${(questionContext || '').substring(0, 60)}" score=${score}`);
      }
    }

    return NextResponse.json({ ...responseData, kv_cache_hit: false }, { headers: { 'X-Cache': 'MISS' } });

  } catch (error: any) {
    console.error("Evaluation Route Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to evaluate the answer accurately." },
      { status: 500 }
    );
  }
}
