import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { detectImageMimeFromMagicBytes } from '@/lib/community/moderation';
import { assertSafePublicUrl, safeFetchHtmlText } from '@/lib/community/url-safety';
import { generateJson, getGeminiKey, Type } from '@/lib/ai/gemini-json';
import { getExtractorApiUrl } from '@/lib/extractor-url';
import { GS_TAGS, parseHashtags, safeExternalUrl, type DepthContext, type GsTag, type MainsAnalysis } from '@/lib/community/types';
import { UPSC_TAXONOMY_TAGS, sanitizeTaxonomyTags } from '@/lib/community/taxonomy';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_TEXT_CHARS = 18000;

const DRAFT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Original, concise UPSC-style headline written in fresh words (8-16 words).',
    },
    summary: {
      type: Type.STRING,
      description: 'Original 2-3 sentence analytical summary in fresh words explaining why this matters for UPSC.',
    },
    gs_tag: {
      type: Type.STRING,
      enum: GS_TAGS,
      description: 'Single best matching UPSC paper tag.',
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 5 short lowercase reader-facing hashtag keywords without # (e.g. federalism, article-280, rbi).',
    },
    taxonomy_tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '20 to 25 normalized lowercase canonical UPSC taxonomy slugs chosen primarily from the provided vocabulary list for cross-post similarity matching.',
    },
    takeaways: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      minItems: '3',
      maxItems: '3',
      description: 'Exactly 3 crisp, original bullet takeaways suitable for UPSC Mains/Prelims notes.',
    },
    discussion_prompt: {
      type: Type.STRING,
      description: '1-2 thought-provoking Mains or Prelims discussion questions for aspirants to debate.',
    },
    mains_analysis: {
      type: Type.OBJECT,
      properties: {
        background: {
          type: Type.STRING,
          description: '1-2 sentence context explaining why this issue is in the news and its historical/policy background.',
        },
        arguments_for: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2-3 concise supporting arguments, merits, or positives.',
        },
        challenges: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2-3 concise concerns, bottlenecks, or criticisms.',
        },
        way_forward: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2-3 concise, actionable policy reforms or next steps.',
        },
        static_links: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2-4 short static UPSC links (Constitutional Articles, Committees, Acts, or Indices).',
        },
      },
      required: ['background', 'arguments_for', 'challenges', 'way_forward', 'static_links'],
    },
    depth_context: {
      type: Type.OBJECT,
      properties: {
        explainer_paragraphs: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '4 to 6 crisp analytical paragraphs (2-3 sentences each) written in original words covering concept, evolution, policy mechanics, stakeholder impact, and UPSC significance.',
        },
        prelims_facts: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '3 to 5 sharp factual pointers useful for UPSC Prelims MCQs (statutory bodies, timelines, thresholds, constitutional provisions, or key terms).',
        },
        data_committees: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2 to 4 relevant committees, Acts, Constitutional Articles, reports, or indices with brief relevance.',
        },
      },
      required: ['explainer_paragraphs', 'prelims_facts', 'data_committees'],
    },
  },
  required: ['title', 'summary', 'gs_tag', 'tags', 'taxonomy_tags', 'takeaways', 'discussion_prompt', 'mains_analysis', 'depth_context'],
};

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function extractTextFromImageInMemory(
  imageBuffer: Buffer,
  mimeType: string
): Promise<string> {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    throw new Error('OCR service is not configured (missing Gemini API key).');
  }

  // Strictly in-memory base64 conversion — never written to disk or cloud storage.
  let base64Data: string | null = imageBuffer.toString('base64');
  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        'Transcribe the readable article text from this newspaper clipping or study screenshot accurately. Preserve paragraphs and key facts. Do NOT describe ads, mastheads, or page numbers. Output plain text only.',
      ],
      config: {
        maxOutputTokens: 2500,
        temperature: 0.1,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });
    return (response.text || '').trim();
  } finally {
    // Immediately release the in-memory image string so nothing lingers.
    base64Data = null;
  }
}

async function extractTextFromUrl(url: string, authHeader: string): Promise<string> {
  // Always validate target URL before passing to extractor OR fetching directly
  await assertSafePublicUrl(url);

  // 1. Try existing extractor service first
  try {
    const apiUrl = getExtractorApiUrl();
    const res = await fetch(`${apiUrl}/api/extract/url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const payload = await res.json();
      const extracted =
        payload?.text ||
        payload?.content ||
        payload?.article?.text ||
        payload?.data?.text ||
        '';
      if (typeof extracted === 'string' && extracted.trim().length > 80) {
        return extracted.trim().slice(0, MAX_TEXT_CHARS);
      }
    }
  } catch {
    // Fall through to SSRF-safe HTML fetch
  }

  // 2. Fallback: SSRF-safe, byte-capped HTML fetch (never persists anything)
  const html = await safeFetchHtmlText(url, { maxBytes: 1_500_000, maxRedirects: 3, timeoutMs: 12_000 });
  const cleanText = stripHtmlToText(html);
  if (cleanText.length < 80) {
    throw new Error('Could not extract readable text from that URL. Please paste the article text or upload a clipping.');
  }
  return cleanText.slice(0, MAX_TEXT_CHARS);
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user, { check: 'new_posts' });
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from posting in Community.' },
        { status: 403 }
      );
    }

    const contentType = req.headers.get('content-type') || '';
    let rawText = '';
    let sourceUrl: string | null = null;
    let sourceType: 'image_ocr' | 'url' | 'text' = 'text';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('image');
      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: 'Please upload a valid newspaper clipping image.' }, { status: 400 });
      }
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'Image is too large. Please keep clippings under 8 MB.' },
          { status: 400 }
        );
      }

      const rawUrl = formData.get('source_url');
      if (typeof rawUrl === 'string' && rawUrl.trim()) {
        sourceUrl = safeExternalUrl(rawUrl);
      }

      // Process strictly in-memory, verify magic bytes, and drop references immediately after OCR
      let imageBuffer: Buffer | null = Buffer.from(await file.arrayBuffer());
      try {
        const verifiedMime = detectImageMimeFromMagicBytes(imageBuffer);
        if (!verifiedMime) {
          return NextResponse.json(
            { error: 'Only valid PNG, JPG, or WEBP images are supported for OCR extraction.' },
            { status: 400 }
          );
        }
        rawText = await extractTextFromImageInMemory(imageBuffer, verifiedMime);
      } finally {
        if (imageBuffer) imageBuffer.fill(0);
        imageBuffer = null;
      }
      sourceType = 'image_ocr';
    } else {
      const body = await req.json().catch(() => ({}));
      const pastedText = typeof body?.text === 'string' ? body.text.trim() : '';
      const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
      sourceUrl = safeExternalUrl(rawUrl);

      if (pastedText.length >= 40) {
        rawText = pastedText.slice(0, MAX_TEXT_CHARS);
        sourceType = 'text';
      } else if (sourceUrl) {
        const authHeader = req.headers.get('authorization') || '';
        rawText = await extractTextFromUrl(sourceUrl, authHeader);
        sourceType = 'url';
      } else {
        return NextResponse.json(
          { error: 'Please upload a clipping image, paste a valid article URL, or enter at least 40 characters of text.' },
          { status: 400 }
        );
      }
    }

    if (rawText.trim().length < 40) {
      return NextResponse.json(
        { error: 'Not enough readable text could be extracted. Try a clearer image or paste the text directly.' },
        { status: 422 }
      );
    }

    const prompt = `You are a UPSC editor turning source notes into an original short brief for aspirants.

RULES:
- Do not copy sentences from the source. Rewrite every line in plain, direct words.
- Focus on facts, constitutional/economic/policy concepts, and exam relevance.
- Skip publisher branding, hype, and filler.
- Avoid AI-writing clichés: delve, crucial, pivotal, landscape, underscore, robust, multifaceted, tapestry, realm, navigate, foster, comprehensive, moreover, furthermore.
- Prefer short sentences over em-dashes.

Return valid JSON with:
- "title": Plain, specific UPSC headline (8-16 words).
- "summary": 2-3 sentence summary in original words (shown on the feed card).
- "gs_tag": One of GS1, GS2, GS3, GS4, Prelims, Essay.
- "tags": 3-5 short lowercase reader-facing topic hashtags (no # symbol).
- "taxonomy_tags": 20-25 normalized lowercase canonical UPSC taxonomy slugs chosen primarily from this vocabulary list (so related posts match accurately):
  [${UPSC_TAXONOMY_TAGS.join(', ')}]
- "takeaways": Exactly 3 concise bullet takeaways (1 sentence each).
- "discussion_prompt": 1-2 Mains or Prelims practice questions.
- "mains_analysis": Structured Mains analysis with:
  - "background": 1-2 sentences of context.
  - "arguments_for": 2-3 merits/positives.
  - "challenges": 2-3 concerns/limitations.
  - "way_forward": 2-3 practical reforms/recommendations.
  - "static_links": 2-4 relevant Articles, Committees, Acts, or static concepts.
- "depth_context": Rich deep-context pack written strictly in fresh original words (never copy sentences verbatim):
  - "explainer_paragraphs": 4-6 crisp paragraphs (2-3 sentences each) covering core concept, background/evolution, mechanism, stakeholder implications, and exam angle.
  - "prelims_facts": 3-5 crisp factual pointers for Prelims MCQs.
  - "data_committees": 2-4 key committees, Acts, Constitutional Articles, reports, or indices referenced.

SOURCE TEXT:
"""
${rawText.slice(0, MAX_TEXT_CHARS)}
"""`;

    const result = await generateJson<{
      title: string;
      summary: string;
      gs_tag: GsTag;
      tags?: string[];
      taxonomy_tags?: string[];
      takeaways: string[];
      discussion_prompt: string;
      mains_analysis?: MainsAnalysis;
      depth_context?: DepthContext;
    }>({
      prompt,
      schema: DRAFT_SCHEMA,
      maxOutputTokens: 4000,
      temperature: 0.35,
      thinkingBudget: 0,
    });

    const d = result.data;
    const gsTag: GsTag = GS_TAGS.includes(d.gs_tag) ? d.gs_tag : 'GS2';
    const tags = parseHashtags(d.tags).slice(0, 5);
    const taxonomyTags = sanitizeTaxonomyTags(d.taxonomy_tags, tags, 25);
    const takeaways = Array.isArray(d.takeaways)
      ? d.takeaways.map((t) => String(t).trim()).filter(Boolean).slice(0, 3)
      : [];

    const rawMa = d.mains_analysis;
    const mainsAnalysis: MainsAnalysis = {
      background: String(rawMa?.background || '').trim(),
      arguments_for: Array.isArray(rawMa?.arguments_for)
        ? rawMa.arguments_for.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [],
      challenges: Array.isArray(rawMa?.challenges)
        ? rawMa.challenges.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [],
      way_forward: Array.isArray(rawMa?.way_forward)
        ? rawMa.way_forward.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [],
      static_links: Array.isArray(rawMa?.static_links)
        ? rawMa.static_links.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
        : [],
    };

    const rawDc = d.depth_context;
    const depthContext: DepthContext = {
      explainer_paragraphs: Array.isArray(rawDc?.explainer_paragraphs)
        ? rawDc.explainer_paragraphs.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
        : [],
      prelims_facts: Array.isArray(rawDc?.prelims_facts)
        ? rawDc.prelims_facts.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
        : [],
      data_committees: Array.isArray(rawDc?.data_committees)
        ? rawDc.data_committees.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [],
    };

    return NextResponse.json({
      success: true,
      draft: {
        title: String(d.title || '').trim(),
        summary: String(d.summary || '').trim(),
        gs_tag: gsTag,
        tags,
        taxonomy_tags: taxonomyTags,
        takeaways,
        discussion_prompt: String(d.discussion_prompt || '').trim(),
        mains_analysis: mainsAnalysis,
        depth_context: depthContext,
        source_url: sourceUrl,
        source_type: sourceType,
      },
      // Explicit confirmation that no source clipping image was retained.
      clipping_retained: false,
    });
  } catch (err: any) {
    const status = err?.status || (err?.message?.includes('not allowed') || err?.message?.includes('Invalid') ? 400 : 500);
    console.error('[community/extract-draft] Error:', err?.message || err);
    return NextResponse.json(
      { error: status >= 500 ? 'Failed to generate draft from source. Please try again.' : err?.message },
      { status }
    );
  }
}
