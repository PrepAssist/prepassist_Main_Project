/**
 * normalizeToHTML — Universal content renderer utility
 *
 * Accepts any content string (HTML, Markdown, plain text) and
 * always returns a clean HTML string safe for dangerouslySetInnerHTML.
 *
 * This ensures all notes render correctly regardless of how they were
 * originally stored — fixing the ### / ** raw markdown display bug
 * for all users permanently at render time.
 */

import { marked } from 'marked';
import JSON5 from 'json5';

const HAS_HTML = /<[a-z][\s\S]*>/i;
const HAS_RAW_MARKDOWN = /^#{1,4}\s|\*\*[^*]+\*\*/m;

// Keys identifying book front-matter that must NEVER appear in study notes.
const FRONT_MATTER_KEYS = [
  'about the author', 'about author', 'preface', 'foreword', 'introduction to the book',
  'table of contents', 'contents', 'new chapters', 'new appendices',
  'changes in this edition', 'year-wise break-up', 'year wise break up',
  'year-wise break up', 'year-wise breakup', 'acknowledgements', 'acknowledgment',
  'bibliography', 'index', 'appendix', 'appendices', 'new appendices and chapters',
  'publisher', 'copyright', 'isbn', 'edition', 'printed by', 'dedication',
  'preface to the', 'note to the', 'prologue', 'epilogue',
  'year-wise break', 'upsc marks', 'upsc questions', 'year-wise',
];
function isFrontMatterKey(key: string): boolean {
  const k = key.toLowerCase().trim();
  return FRONT_MATTER_KEYS.some(fm => k.includes(fm));
}

function parseObjectToMarkdown(val: any, depth = 1): string {
  if (!val) return '';
  if (typeof val === 'string') return val;

  if (Array.isArray(val)) {
    return val.map(item => {
      // Skip year/marks data rows (e.g. {Year: 1993, Marks: 89})
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const keys = Object.keys(item).map(k => k.toLowerCase());
        if (keys.every(k => ['year', 'marks', 'questions', 'no', 'number'].includes(k))) {
          return '';
        }
      }
      if (typeof item === 'string') {
        const cleanItem = item.replace(/^[-\*\u2022]\s*/, '').trim();
        return `- ${cleanItem}`;
      }
      return parseObjectToMarkdown(item, depth);
    }).filter(Boolean).join('\n');
  }

  if (typeof val === 'object') {
    const lines: string[] = [];
    // Smart heuristic for object with "title/heading" and "content/body"
    const keys = Object.keys(val).map(k => k.toLowerCase());
    if (keys.length <= 4 && (keys.includes('title') || keys.includes('heading')) && (keys.includes('content') || keys.includes('body') || keys.includes('description'))) {
        const titleKey = Object.keys(val).find(k => k.toLowerCase() === 'title' || k.toLowerCase() === 'heading');
        const contentKey = Object.keys(val).find(k => k.toLowerCase() === 'content' || k.toLowerCase() === 'body' || k.toLowerCase() === 'description');
        if (titleKey && contentKey) {
            const title = val[titleKey];
            const content = parseObjectToMarkdown(val[contentKey], depth + 1);
            if (typeof title === 'string') {
               return `### ${title}\n\n${content}`;
            }
        }
    }

    for (const [key, value] of Object.entries(val)) {
      // HARD FILTER: skip any front-matter keys at any nesting level
      if (isFrontMatterKey(key)) continue;

      // Transparent pass-through for 'notes' / 'description' / 'markdown' wrapper keys
      if ((key.toLowerCase() === 'notes' || key.toLowerCase() === 'description' || key.toLowerCase() === 'markdown' || key.toLowerCase() === 'values') && (Array.isArray(value) || typeof value === 'string')) {
        const rendered = parseObjectToMarkdown(value, depth);
        if (rendered.trim()) lines.push(rendered);
        continue;
      }
      // Transparent pass-through for the specific weird legacy wrapper key
      if (key.includes('ALLOWED SUBJECTS')) continue;

      if (depth === 1) {
        // Top-level section: use ## heading
        const rendered = parseObjectToMarkdown(value, depth + 1);
        if (rendered.trim()) lines.push(`## ${key}\n\n${rendered}`);
      } else {
        // Nested keys: use inline bold bullet to prevent heading overcrowding
        if (typeof value === 'string' && value.trim()) {
          lines.push(`- **${key}:** ${value.trim()}`);
        } else if (Array.isArray(value)) {
          const rendered = parseObjectToMarkdown(value, depth + 1);
          if (rendered.trim()) lines.push(`**${key}:**\n${rendered}`);
        } else if (typeof value === 'object' && value !== null) {
          const rendered = parseObjectToMarkdown(value, depth + 1);
          if (rendered.trim()) lines.push(`**${key}:**\n${rendered}`);
        } else if (value !== null && value !== undefined) {
          lines.push(`- **${key}:** ${String(value)}`);
        }
      }
    }
    return lines.join('\n\n');
  }

  return String(val);
}

function parsePythonDictFallback(raw: string): string {
  let clean = raw;
  clean = clean.replace(/\{'([^']+)'\s*:\s*/g, '### $1\n\n');
  clean = clean.replace(/,\s*'([^']+)'\s*:\s*/g, '\n\n### $1\n\n');
  clean = clean.replace(/["']\s*,\s*["']/g, '\n- ');
  clean = clean.replace(/[\{\}\[\]']/g, '');
  return clean.trim();
}

function parsePythonLiteralToMarkdown(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.trim();

  // Pattern 1: Plain python stringified list: ['- item 1', '- item 2']
  if (text.startsWith('[') && text.endsWith(']')) {
    const items: string[] = [];
    const strRegex = /(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")/g;
    let match;
    // Before treating it as a flat array of strings, check if it looks like an array of objects
    if (text.includes('{') && text.includes('}')) {
      return parsePythonDictFallback(text);
    }
    while ((match = strRegex.exec(text)) !== null) {
      const val = (match[1] !== undefined ? match[1] : match[2]).replace(/\\'/g, "'").replace(/\\"/g, '"');
      const cleanVal = val.replace(/^[-\*\u2022]\s*/, '').trim();
      if (cleanVal) items.push(`- ${cleanVal}`);
    }
    if (items.length > 0) return items.join('\n');
  }

  // Pattern 2: Python dictionary string: {'Header': 'Content' or ['Item'], ...}
  if (text.startsWith('{') && text.endsWith('}')) {
    const blocks: string[] = [];
    const pairRegex = /(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")\s*:\s*(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)"|(\[[^\]]*\]|\{[^\}]*\}))/g;
    let match;
    while ((match = pairRegex.exec(text)) !== null) {
      const key = (match[1] !== undefined ? match[1] : match[2]).replace(/\\'/g, "'");
      const valStr = match[3] !== undefined ? match[3] : (match[4] !== undefined ? match[4] : match[5]);
      
      if (!valStr) continue;

      if (key.toLowerCase() !== 'notes' && key.toLowerCase() !== 'description') {
        blocks.push(`### ${key}\n`);
      }

      if (valStr.startsWith('[') && valStr.endsWith(']')) {
        const listItems: string[] = [];
        const itemRegex = /(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")/g;
        let itemMatch;
        while ((itemMatch = itemRegex.exec(valStr)) !== null) {
          const itemVal = (itemMatch[1] !== undefined ? itemMatch[1] : itemMatch[2]).replace(/\\'/g, "'");
          const cleanItem = itemVal.replace(/^[-\*\u2022]\s*/, '').trim();
          if (cleanItem) listItems.push(`- ${cleanItem}`);
        }
        blocks.push(listItems.join('\n'));
      } else if (valStr.startsWith('{') && valStr.endsWith('}')) {
        blocks.push(parsePythonLiteralToMarkdown(valStr));
      } else {
        const cleanVal = valStr.replace(/\\'/g, "'").replace(/\\"/g, '"').trim();
        blocks.push(cleanVal);
      }
    }

    if (blocks.length > 0) return blocks.join('\n\n');
  }

  return parsePythonDictFallback(text);
}

export function cleanPythonDictOrJsonToMarkdown(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let trimmed = raw.trim();

  // Detect raw Python dict or array string formats e.g. {'key': 'val'} or ['item1', 'item2']
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      // First try standard JSON
      const parsed = JSON.parse(trimmed);
      return parseObjectToMarkdown(parsed);
    } catch (e1) {
      try {
        // Fallback to JSON5 to natively handle Python's single quotes, unquoted keys, and trailing commas
        const parsed = JSON5.parse(trimmed);
        return parseObjectToMarkdown(parsed);
      } catch (e2) {
        // Absolute worst case fallback for completely broken strings
        return parsePythonLiteralToMarkdown(trimmed);
      }
    }
  }

  return raw;
}

export function cleanHtmlTagsToMarkdown(text: string): string {
  if (!text || typeof text !== 'string') return '';

  let res = text;

  // 1. Decode common HTML entities first
  res = res
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');

  // 2. Convert headings to markdown
  res = res.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n');
  res = res.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n');
  res = res.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n');
  res = res.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n');

  // 3. Convert blockquotes and hr
  res = res.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '\n> $1\n');
  res = res.replace(/<hr\s*\/?>/gi, '\n---\n');

  // 4. Convert list items with bold headers: <li><b>Title</b>: text</li> or <li><strong>Title</strong>: text</li>
  res = res.replace(/<li>\s*<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>\s*:?\s*/gi, '\n* **$1**: ');

  // 5. Convert pre-numbered <li> items e.g. <li>1. Item</li>
  res = res.replace(/<li>\s*(\d+[.)]\s*)/gi, '\n$1');

  // 6. Convert general <li> items to markdown bullet points
  res = res.replace(/<li>\s*/gi, '\n* ');
  res = res.replace(/<\/li>\s*/gi, '\n');

  // 7. Convert bold tags to markdown
  res = res.replace(/<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**');

  // 8. Convert italic tags to markdown
  res = res.replace(/<(?:i|em)>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*');

  // 9. Convert paragraph tags to double newlines
  res = res.replace(/<\/p>/gi, '\n\n');
  res = res.replace(/<p[^>]*>/gi, '');
  res = res.replace(/<br\s*\/?>/gi, '\n');

  // 10. Remove structural container tags (div, ul, ol, span, section, article, etc.)
  res = res.replace(/<\/?(?:div|ul|ol|span|section|article)[^>]*>/gi, '\n');

  // 11. Strip any remaining rogue HTML tags
  res = res.replace(/<[^>]+>/g, '');

  // 12. Clean up extra whitespace and empty lines
  res = res.replace(/[ \t]+/g, ' ');
  res = res.replace(/\n[ \t]+/g, '\n');
  res = res.replace(/\n{3,}/g, '\n\n');

  return res.trim();
}

/**
 * sanitizeXrayMarkdown — X-Ray reading engine standard cleaner
 * Cleans OCR hyphenations, converts rogue HTML tags to Markdown, prevents accidental code blocks from leading indentation,
 * cleans OCR stuttering/hallucinations, and ensures broadsheet paragraph flow.
 */
export function sanitizeXrayMarkdown(content: string): string {
  if (!content || typeof content !== 'string') return '';

  let md = content;

  // 1. Unescape literal \n, \t, \r sequences from double-escaped JSON/storage
  md = md.replace(/\\n/g, '\n').replace(/\\t/g, '  ').replace(/\\r/g, '');

  // 1b. Clean HTML tags (<li>, <b>, <ul>, <div>, etc.) into clean Markdown
  md = cleanHtmlTagsToMarkdown(md);

  // 2. Fix hyphenated line breaks from OCR/column layouts (e.g. "offi-\ncer" -> "officer")
  md = md.replace(/([a-zA-Z])-\s*\n\s*([a-zA-Z])/g, '$1$2');

  // 3. Strip LLM conversational preambles (e.g. "Here's the text from the image, transcribed into Markdown:", "Below is the text...")
  md = md.replace(/(?:^|\n)\s*#*\s*(?:Here(?:'s|’s|\s+is|\s+are|\s+have\s+been)|Below\s+(?:is|are)|Sure!?|Certainly!?|Transcribed\s+text|Text\s+from\s+(?:the\s+)?image)[^\n]*(?:\n+|$)/gi, '\n\n');
  md = md.replace(/^---+\s*\n+/i, '');

  // 3b. Strip redundant top-level module/chapter duplicate banner if present
  md = md.replace(/^#\s*(?:MODULE|CHAPTER|PART)\s+\d+[^:\n]*[:\-]?\s*[^\n]*\n+/i, '');

  // 4. Strip accidental code blocks from leading 4+ spaces on non-list paragraphs, while preserving list indentation
  md = md.replace(/^[ \t]{4,}(?![-*•]|\d+[.)])/gm, '');

  // 5. Strip any rogue HTML <mark> tags or hallucinated headline markers
  md = md.replace(/<\/?mark[^>]*>/gi, '');
  md = md.replace(/^--#\s*/gm, '');
  // 5b. Fix glued or inline ### headings (e.g. "word### HEADING" -> "word\n\n### HEADING\n\n")
  md = md.replace(/([^\n\s])\s*#{1,6}\s*/g, '$1\n\n### ');
  md = md.replace(/(?<!\n)(#{1,6}\s+[^\n]+)/g, '\n\n$1\n\n');
  md = md.replace(/#{2,}/g, '');

  // 6. Demote numbered micro-headings (e.g. ## 1.1 Title -> ### 1.1 Title) so they don't overpower body text
  md = md.replace(/^(#{1,2})\s+(\d+\.\d+\s+.*)/gm, (m, p1, p2) => `### ${p2}`);

  // 6b. Demote deep headers (####, #####) to clean ### subheadings
  md = md.replace(/^(#{4,})\s+/gm, '### ');

  // 7. Fix broken numbered list items (e.g. "1.\nText" -> "1. Text")
  md = md.replace(/^(\d+\.)\s*\n\s*/gm, '$1 ');

  // 8. Remove single word stuttering from OCR (e.g. "the the" -> "the")
  md = md.replace(/\b(\w+)\s+\1\b/gi, '$1');

  // 9. Paragraph continuity: preserve real paragraphs (\n\n) but merge single line-breaks
  // that don't belong to list items, headers, blockquotes, tables, or code fences into spaces
  const lines = md.split('\n');
  const normalizedLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const curr = lines[i];
    const trimmed = curr.trim();

    // Check if this line is a header, bullet list, numbered list, blockquote, table row, or code fence
    const isSpecial = /^#{1,6}\s|^[-*•]\s|^\d+[.)]\s|^>\s|^---|^\s*\||^\s*```/.test(trimmed);

    if (i > 0) {
      const prev = lines[i - 1];
      const prevTrimmed = prev.trim();
      const prevIsSpecial = /^#{1,6}\s|^[-*•]\s|^\d+[.)]\s|^>\s|^---|^\s*\||^\s*```/.test(prevTrimmed);

      // If neither previous nor current is empty, and neither is special, merge with space
      if (prevTrimmed && trimmed && !prevIsSpecial && !isSpecial) {
        normalizedLines[normalizedLines.length - 1] += ' ' + trimmed;
        continue;
      }
    }

    normalizedLines.push(curr);
  }

  const combined = normalizedLines.join('\n').trim();

  // 10. Trim dangling incomplete/cut-off sentence fragment at the very end of extracted text
  return trimIncompleteTrailingSentence(combined);
}

/**
 * Trims incomplete, cut-off, or dangling trailing sentences at the end of extracted text
 * caused by PDF page clipping or OCR bounds. Ensures the text terminates on a clean, complete sentence.
 */
export function trimIncompleteTrailingSentence(text: string): string {
  if (!text || typeof text !== 'string') return '';
  let trimmed = text.trim();
  if (!trimmed) return '';

  // 1. Preserve markdown headings, table rows, and code fence blocks at the end
  if (/(?:^|\n)#{1,6}\s+[^\n]+$/.test(trimmed) || /[|`]$/.test(trimmed)) {
    return trimmed;
  }

  // 2. If it already ends with valid terminal punctuation (or terminal punctuation + quotes/brackets)
  if (/[.!?]["'”’\)\]\}]*$/.test(trimmed)) {
    return trimmed;
  }

  // 3. Check if the last line is a list item (e.g. "- Point" or "1. Point")
  const lastLineMatch = trimmed.match(/(?:^|\n)([-*•]|\d+[.)])\s+([^\n]+)$/);
  if (lastLineMatch) {
    const listContent = lastLineMatch[2].trim();
    if (listContent && !/[.!?]$/.test(listContent)) {
      return trimmed + '.';
    }
    return trimmed;
  }

  // 4. Find the last terminal sentence boundary (. ! ?)
  const match = trimmed.match(/^([\s\S]*[.!?]["'”’\)\]\}]*)([\s\S]*)$/);
  if (match && match[1]) {
    const validBody = match[1].trim();
    const danglingTail = (match[2] || '').trim();

    // If we have a solid block of complete sentences before this dangling tail
    if (validBody.length >= 25 && danglingTail.length > 0) {
      // Don't trim if the dangling tail is a valid markdown structure (e.g., table or code)
      if (!danglingTail.startsWith('#') && !danglingTail.startsWith('|') && !danglingTail.startsWith('```')) {
        return validBody;
      }
    }
  }

  // 5. If it's a standalone single phrase/sentence that simply misses a period
  if (/^[a-zA-Z0-9]/.test(trimmed) && !/[.!?]$/.test(trimmed)) {
    return trimmed + '.';
  }

  return trimmed;
}

export function normalizeToHTML(content: string): string {
  if (!content) return '';

  // Step 0a: Unescape literal \n and \t sequences that were double-escaped during JSON storage.
  let normalized = content
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '  ')
    .replace(/\\r/g, '');

  // Step 0b: Clean any raw Python dict strings or JSON structures before rendering
  const cleanedContent = cleanPythonDictOrJsonToMarkdown(normalized);

  // Step 0c: Apply X-Ray clean markdown sanitization
  const sanitized = sanitizeXrayMarkdown(cleanedContent);

  // Already clean HTML — render as-is
  if (HAS_HTML.test(sanitized) && !HAS_RAW_MARKDOWN.test(sanitized)) {
    return sanitized;
  }

  // Mixed HTML + markdown, or pure markdown — strip HTML wrappers and parse markdown
  let plainMarkdown = sanitized;

  if (HAS_HTML.test(sanitized)) {
    plainMarkdown = sanitized
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/div>/gi, '\n')
      .replace(/<\/h[1-6]>/gi, '\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<li>/gi, '- ')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // Convert markdown → HTML
  return marked.parse(plainMarkdown) as string;
}

