import { NextResponse } from "next/server";
import { getExtractorApiUrl } from "@/lib/extractor-url";
import crypto from "crypto";

interface XRayKVCacheEntry {
  data: any;
  expiresAt: number;
  createdAt: number;
}

// In-Memory Key-Value Cache for X-Ray Queries (TTL: 2 hours)
const xrayKVCache = new Map<string, XRayKVCacheEntry>();
const CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 2500;

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

function computeXRayKVKey(sentence: string, subject?: string | null, sectionHeading?: string | null, localContext?: string | null): string {
  const cleanSentence = typeof sentence === 'string' ? sentence.trim().toLowerCase() : String(sentence || '').trim().toLowerCase();
  const cleanSubject = typeof subject === 'string' ? subject.trim().toLowerCase() : (subject ? String(subject).trim().toLowerCase() : 'general');
  const cleanHeading = typeof sectionHeading === 'string' ? sectionHeading.trim().toLowerCase() : (sectionHeading ? String(sectionHeading).trim().toLowerCase() : '');
  const cleanContext = typeof localContext === 'string' ? localContext.substring(0, 120).trim().toLowerCase() : '';
  const norm = `${cleanSubject}:${cleanHeading}:${cleanContext}:${cleanSentence}`;
  return crypto.createHash('sha256').update(norm).digest('hex');
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { sentence, subject, local_context, section_heading } = body;

    if (!sentence || typeof sentence !== 'string' || !sentence.trim()) {
      return NextResponse.json({ error: "Sentence not provided." }, { status: 400 });
    }

    const cacheKey = computeXRayKVKey(sentence, subject, section_heading, local_context);
    const cached = xrayKVCache.get(cacheKey);
    const now = Date.now();

    if (cached && now < cached.expiresAt) {
      const payload = typeof cached.data === 'object' && cached.data !== null 
        ? { ...cached.data, kv_cache_hit: true } 
        : cached.data;
      return NextResponse.json(
        payload,
        { headers: { "X-Cache": "HIT", "X-Cache-TTL": String(cached.expiresAt - now) } }
      );
    }

    const apiUrl = getExtractorApiUrl();
    const authHeader = req.headers.get("Authorization") || req.headers.get("authorization") || "Bearer dev-bypass-token";
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    const response = await fetch(`${apiUrl}/xray/query`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader
      },
      body: JSON.stringify({ 
        sentence,
        subject: subject || null,
        local_context: local_context || null,
        section_heading: section_heading || null
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`XRay Query API failed: ${response.statusText} - ${errText}`);
    }

    const data = await response.json();

    // Store in BFF Key-Value Cache only if valid response without error
    if (data && !data.error) {
      if (xrayKVCache.size >= MAX_CACHE_ENTRIES) {
        // Evict oldest 20%
        const keys = Array.from(xrayKVCache.keys());
        for (let i = 0; i < Math.floor(MAX_CACHE_ENTRIES * 0.2); i++) {
          xrayKVCache.delete(keys[i]);
        }
      }

      const writeTime = Date.now();
      xrayKVCache.set(cacheKey, {
        data,
        expiresAt: writeTime + CACHE_TTL_MS,
        createdAt: writeTime
      });
    }

    return NextResponse.json(data, { headers: { "X-Cache": "MISS" } });

  } catch (error: any) {
    console.error("X-Ray API Error:", error);
    return NextResponse.json({ error: error.message || "Internal X-Ray Engine Failure" }, { status: 500 });
  }
}
