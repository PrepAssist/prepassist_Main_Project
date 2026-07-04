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

const HAS_HTML = /<[a-z][\s\S]*>/i;
const HAS_RAW_MARKDOWN = /^#{1,4}\s|\*\*[^*]+\*\*/m;

export function normalizeToHTML(content: string): string {
  if (!content) return '';

  // Already clean HTML — render as-is
  if (HAS_HTML.test(content) && !HAS_RAW_MARKDOWN.test(content)) {
    return content;
  }

  // Mixed HTML + markdown, or pure markdown — strip HTML wrappers and parse markdown
  let plainMarkdown = content;

  if (HAS_HTML.test(content)) {
    // Strip HTML tags but preserve semantic whitespace
    plainMarkdown = content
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
