import { NextResponse } from 'next/server';
import { cleanNewspaperText, segmentStories, selectCandidatesForIndexing, type StoryCandidate } from '@/lib/newspaper-cleaner';
import { getPdfCache, setPdfCache } from '@/lib/pdf-cache';
import {
  generateJson,
  mapWithConcurrency,
  addUsage,
  emptyUsage,
  Type,
  type Schema,
  type TokenUsage,
} from '@/lib/ai/gemini-json';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const ROUTE_VERSION = 'v2-two-stage-2026-08-01';

/* --------------------------------------------------------------------------
 * Tuning knobs
 * ------------------------------------------------------------------------ */

const TARGET_MIN_ARTICLES = 12;
const TARGET_MAX_ARTICLES = 18;

/** Chars of snippet index sent to stage 1. ~4 chars/token, so ~4k tokens. */
const INDEX_CHAR_BUDGET = 16000;
/** Chars of source text handed to a single article synthesis. */
const SYNTHESIS_CHAR_BUDGET = 5000;
/** Parallel stage-2 calls. Higher finishes sooner but risks provider rate limits. */
const SYNTHESIS_CONCURRENCY = 5;
/** Stop launching new synthesis calls after this much wall time. */
const DEADLINE_MS = 210_000;

/* --------------------------------------------------------------------------
 * Schemas
 * ------------------------------------------------------------------------ */

const topicSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    topics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subject: { type: Type.STRING },
          chunks: { type: Type.ARRAY, items: { type: Type.INTEGER } },
        },
        required: ['title', 'subject', 'chunks'],
      },
    },
  },
  required: ['topics'],
};

const articleSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    content: { type: Type.STRING },
  },
  required: ['title', 'tags', 'content'],
};

type SelectedTopic = { title: string; subject: string; chunks: number[] };

/* --------------------------------------------------------------------------
 * PDF -> text
 * ------------------------------------------------------------------------ */

async function extractPdfText(buffer: Buffer): Promise<string> {
  const cached = await getPdfCache(buffer, 'raw_text');
  if (cached) return cached;

  let finalBuffer = buffer;
  try {
    const { PDFDocument } = await import('pdf-lib');
    const tempDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    finalBuffer = Buffer.from(await tempDoc.save());
  } catch (rebuildErr) {
    console.warn('[process-newspaper] pdf-lib repair skipped:', rebuildErr);
  }

  const PDFParser = (await import('pdf2json')).default;
  const rawText = await new Promise<string>((resolve, reject) => {
    const pdfParser = new PDFParser(null, true);
    pdfParser.on('pdfParser_dataError', (errData: { parserError: unknown }) =>
      reject(errData.parserError)
    );
    pdfParser.on('pdfParser_dataReady', () => resolve(pdfParser.getRawTextContent()));
    pdfParser.parseBuffer(finalBuffer);
  });

  if (!rawText || rawText.trim().length < 100) {
    throw new Error('No readable text extracted from newspaper PDF.');
  }

  await setPdfCache(buffer, 'raw_text', rawText);
  return rawText;
}

/* --------------------------------------------------------------------------
 * Stage 1 — index the paper, pick the stories
 * ------------------------------------------------------------------------ */

function buildIndexPayload(candidates: StoryCandidate[]): string {
  const lines: string[] = [];
  let used = 0;
  for (const candidate of candidates) {
    const line = `[${candidate.index}] (${candidate.categoryName}) ${candidate.snippet}`;
    if (used + line.length > INDEX_CHAR_BUDGET) break;
    lines.push(line);
    used += line.length;
  }
  return lines.join('\n');
}

async function selectTopics(
  candidates: StoryCandidate[],
  newspaperType: string,
  usage: TokenUsage
): Promise<SelectedTopic[]> {
  const indexPayload = buildIndexPayload(candidates);

  const prompt = `You are a Senior UPSC Civil Services Current Affairs Editor.

Below is an index of text blocks extracted from today's ${newspaperType}. Each line is:
[block number] (auto-detected subject) first ~220 characters of the block.

Identify ${TARGET_MIN_ARTICLES} to ${TARGET_MAX_ARTICLES} DISTINCT, HIGH-YIELD UPSC current affairs topics.

Rules:
- Group every block that belongs to the same story into one topic. A topic may cite 1-4 block numbers.
- Cover the full syllabus spread where the paper allows it: Polity & Governance, Economy, Environment & Climate, International Relations, Science & Technology, Agriculture, History & Culture, Social Issues, Ethics & Administration, Internal Security.
- Ignore sports, entertainment, crime blotter, stock tables, obituaries and advertisements.
- Prefer policy decisions, schemes, judgments, reports, treaties, indices, appointments of constitutional significance, and editorials with analytical value.
- Never invent a topic that is not supported by the listed blocks.
- "subject" must be the primary GS area, e.g. "GS2 Polity", "GS3 Economy".

Return ${TARGET_MIN_ARTICLES}-${TARGET_MAX_ARTICLES} topics.

INDEX:
${indexPayload}`;

  const result = await generateJson<{ topics: SelectedTopic[] }>({
    prompt,
    schema: topicSchema,
    maxOutputTokens: 3000,
    temperature: 0.15,
  });

  addUsage(usage, result.usage);

  const byIndex = new Map<number, StoryCandidate>(
    candidates.map((c): [number, StoryCandidate] => [c.index, c])
  );
  const seenTitles = new Set<string>();

  return (result.data?.topics ?? [])
    .map((topic) => ({
      title: String(topic.title || '').trim(),
      subject: String(topic.subject || '').trim(),
      chunks: (Array.isArray(topic.chunks) ? topic.chunks : [])
        .map((n) => Number(n))
        .filter((n) => byIndex.has(n)),
    }))
    .filter((topic) => {
      if (!topic.title || topic.chunks.length === 0) return false;
      const key = topic.title.toLowerCase();
      if (seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    })
    .slice(0, TARGET_MAX_ARTICLES);
}

/* --------------------------------------------------------------------------
 * Stage 2 — synthesize one article per topic
 * ------------------------------------------------------------------------ */

function buildSourceText(topic: SelectedTopic, byIndex: Map<number, StoryCandidate>): string {
  const parts: string[] = [];
  let used = 0;
  for (const chunkIndex of topic.chunks) {
    const candidate = byIndex.get(chunkIndex);
    if (!candidate) continue;
    const remaining = SYNTHESIS_CHAR_BUDGET - used;
    if (remaining <= 200) break;
    const slice = candidate.text.slice(0, remaining);
    parts.push(slice);
    used += slice.length;
  }
  return parts.join('\n\n');
}

async function synthesizeArticle(
  topic: SelectedTopic,
  byIndex: Map<number, StoryCandidate>,
  newspaperType: string,
  todayStr: string
) {
  const sourceText = buildSourceText(topic, byIndex);

  // Content instructions are deliberately identical in substance to the previous
  // single-call prompt so published articles keep the same house format.
  const prompt = `You are a Senior UPSC Civil Services Current Affairs Editor for PrepAssist.

Write ONE comprehensive UPSC current affairs article on the topic "${topic.title}" (${topic.subject}), using only the newspaper text supplied below.

Return:
- "title": a clear, professional editorial headline.
- "tags": 3-5 lowercase subject tags, e.g. ["polity", "supremecourt", "gs2"]. No leading '#'.
- "content": textbook-style Markdown study notes. Use a main header (#), key subheadings (##), **bold** keywords, background context, the key facts and figures from the source, and a closing analytical "Mains takeaways" section written for UPSC answer writing.

Rules:
- Ground every fact in the supplied text. Do not invent figures, dates or names.
- Write for a candidate revising this topic months later, so include the context the clipping assumes.
- Do not mention that the text came from an extract.

NEWSPAPER TEXT:
${sourceText}`;

  const result = await generateJson<{ title: string; tags: string[]; content: string }>({
    prompt,
    schema: articleSchema,
    maxOutputTokens: 2600,
    temperature: 0.25,
  });

  const article = result.data;
  if (!article?.content || article.content.trim().length < 200) {
    throw new Error(`Synthesis produced no usable content for "${topic.title}"`);
  }

  return {
    usage: result.usage,
    article: {
      title: (article.title || topic.title).trim(),
      source: newspaperType,
      publishDate: todayStr,
      tags: (Array.isArray(article.tags) ? article.tags : [])
        .map((t) => String(t).replace(/^#/, '').toLowerCase().trim())
        .filter(Boolean),
      content: article.content.trim(),
    },
  };
}

/* --------------------------------------------------------------------------
 * Route
 * ------------------------------------------------------------------------ */

export async function GET() {
  return NextResponse.json({
    version: ROUTE_VERSION,
    status: 'ok',
    targetArticles: `${TARGET_MIN_ARTICLES}-${TARGET_MAX_ARTICLES}`,
  });
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const usage = emptyUsage();

  try {
    const reqBody = await req.json();
    const fileUrl = reqBody.fileUrl;
    const newspaperType = reqBody.provider || 'Daily Newspaper';

    if (!fileUrl) {
      return NextResponse.json({ error: 'Missing PDF fileUrl or provider type' }, { status: 400 });
    }

    // The external FastAPI extractor is intentionally NOT called. It ran on every
    // upload with a 15s timeout, and when it answered it capped the result well
    // below target — the original cause of 4-5 article yields.

    const pdfRes = await fetch(fileUrl);
    if (!pdfRes.ok) {
      throw new Error(`Failed to download newspaper PDF from storage: ${pdfRes.statusText}`);
    }
    const buffer = Buffer.from(await pdfRes.arrayBuffer());

    // Re-uploading the same PDF after a partial failure used to re-run the whole
    // LLM pipeline. Serve the previous result instead; send { force: true } to
    // deliberately regenerate.
    if (!reqBody.force) {
      const cachedArticles = await getPdfCache(buffer, 'newspaper_articles');
      if (Array.isArray(cachedArticles) && cachedArticles.length > 0) {
        console.log(`[process-newspaper] Cache hit: ${cachedArticles.length} articles, 0 tokens spent.`);
        return NextResponse.json({
          success: true,
          provider: newspaperType,
          results: cachedArticles,
          count: cachedArticles.length,
          cached: true,
          _version: ROUTE_VERSION,
        });
      }
    }

    const rawText = await extractPdfText(buffer);
    const cleanedText = cleanNewspaperText(rawText);

    const candidates = segmentStories(cleanedText);
    if (candidates.length === 0) {
      throw new Error('No UPSC-relevant blocks found in this newspaper PDF.');
    }

    const indexed = selectCandidatesForIndexing(candidates);
    const byIndex = new Map<number, StoryCandidate>(
      candidates.map((c): [number, StoryCandidate] => [c.index, c])
    );

    console.log(
      `[process-newspaper] ${rawText.length} raw chars -> ${cleanedText.length} cleaned -> ` +
        `${candidates.length} candidates -> ${indexed.length} indexed`
    );

    const topics = await selectTopics(indexed, newspaperType, usage);
    if (topics.length === 0) {
      throw new Error('Stage 1 selected no topics from this newspaper.');
    }
    console.log(`[process-newspaper] Stage 1 selected ${topics.length} topics.`);

    const todayStr = new Date().toISOString().split('T')[0];

    const outcomes = await mapWithConcurrency(topics, SYNTHESIS_CONCURRENCY, async (topic) => {
      if (Date.now() - startedAt > DEADLINE_MS) {
        throw new Error('Skipped: route deadline reached before synthesis started');
      }
      return synthesizeArticle(topic, byIndex, newspaperType, todayStr);
    });

    const results: Array<Record<string, unknown>> = [];
    const failures: Array<{ topic: string; error: string }> = [];

    outcomes.forEach((outcome, i) => {
      if (outcome.ok) {
        addUsage(usage, outcome.value.usage);
        results.push(outcome.value.article);
      } else {
        failures.push({ topic: topics[i].title, error: outcome.error });
      }
    });

    if (results.length === 0) {
      throw new Error(
        `All ${topics.length} article syntheses failed. First error: ${failures[0]?.error ?? 'unknown'}`
      );
    }

    await setPdfCache(buffer, 'newspaper_articles', results);

    const elapsedMs = Date.now() - startedAt;
    console.log(
      `[process-newspaper] Done: ${results.length}/${topics.length} articles in ${elapsedMs}ms. ` +
        `Tokens: ${usage.totalTokens} across ${usage.calls} calls ` +
        `(prompt ${usage.promptTokens}, output ${usage.outputTokens}, thinking ${usage.thoughtTokens}).`
    );

    return NextResponse.json({
      success: true,
      provider: newspaperType,
      results,
      count: results.length,
      _version: ROUTE_VERSION,
      diagnostics: {
        rawChars: rawText.length,
        cleanedChars: cleanedText.length,
        candidateBlocks: candidates.length,
        indexedBlocks: indexed.length,
        topicsSelected: topics.length,
        articlesReturned: results.length,
        failures,
        elapsedMs,
        tokenUsage: usage,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[process-newspaper] Route error:', err);
    return NextResponse.json(
      {
        error: 'Execution crashed at: ' + message,
        _version: ROUTE_VERSION,
        tokenUsage: usage,
      },
      { status: 500 }
    );
  }
}
