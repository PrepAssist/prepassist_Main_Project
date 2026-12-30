import { generateJson, Type } from '@/lib/ai/gemini-json';
import {
  UPSC_TAXONOMY_TAGS,
  normalizeTaxonomyTag,
  sanitizeTaxonomyTags,
} from './taxonomy';
import type { DepthContext, GsTag, MainsAnalysis } from './types';

const AUTO_TAG_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    taxonomy_tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '20 to 25 normalized lowercase canonical UPSC taxonomy slugs.',
    },
  },
  required: ['taxonomy_tags'],
};

/**
 * Fast deterministic keyword fallback against UPSC_TAXONOMY_TAGS in case
 * the LLM call times out or is unavailable.
 */
function fallbackMatchTaxonomyTags(text: string, existingTags: string[]): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const slug of UPSC_TAXONOMY_TAGS) {
    const phrase = slug.replace(/-/g, ' ');
    if (lower.includes(slug) || (phrase.length >= 4 && lower.includes(phrase))) {
      hits.push(slug);
    }
  }
  return sanitizeTaxonomyTags([...existingTags, ...hits], existingTags, 25);
}

/**
 * Automatically generates 20-25 canonical UPSC taxonomy slugs for a post
 * from its title, summary, takeaways, tags, Mains analysis, and Deep Context.
 * Never throws: falls back to deterministic vocabulary matching on error.
 */
export async function autoGenerateTaxonomyTags(input: {
  title: string;
  summary: string;
  gs_tag: GsTag;
  takeaways?: string[];
  tags?: string[];
  existing_taxonomy_tags?: string[];
  notes?: string;
  mains_analysis?: MainsAnalysis | null;
  depth_context?: DepthContext | null;
}): Promise<string[]> {
  const existing = sanitizeTaxonomyTags(
    input.existing_taxonomy_tags || [],
    input.tags || [],
    25
  );
  // If already populated with >= 20 canonical tags, keep them
  if (existing.length >= 20) {
    return existing;
  }

  const parts = [
    `Title: ${input.title || ''}`,
    `GS Paper: ${input.gs_tag || ''}`,
    `Summary: ${input.summary || ''}`,
    input.takeaways?.length ? `Takeaways: ${input.takeaways.join(' | ')}` : '',
    input.tags?.length ? `Hashtags: ${input.tags.join(', ')}` : '',
    input.notes ? `Notes: ${input.notes.slice(0, 600)}` : '',
    input.mains_analysis?.background ? `Background: ${input.mains_analysis.background}` : '',
    input.mains_analysis?.static_links?.length
      ? `Static links: ${input.mains_analysis.static_links.join(', ')}`
      : '',
    input.depth_context?.prelims_facts?.length
      ? `Prelims facts: ${input.depth_context.prelims_facts.join(' | ')}`
      : '',
    input.depth_context?.data_committees?.length
      ? `Committees/Data: ${input.depth_context.data_committees.join(' | ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const result = await generateJson<{ taxonomy_tags: string[] }>({
      prompt: `Assign 20 to 25 normalized lowercase canonical UPSC taxonomy slugs that best describe this post. Prefer exact slugs from the controlled vocabulary below so related posts match accurately.\n\nVOCABULARY:\n[${UPSC_TAXONOMY_TAGS.join(', ')}]\n\nPOST:\n${parts}`,
      schema: AUTO_TAG_SCHEMA,
      maxOutputTokens: 650,
      temperature: 0.2,
      thinkingBudget: 0,
    });
    const generated = sanitizeTaxonomyTags(
      [...existing, ...(result.data?.taxonomy_tags || [])],
      input.tags || [],
      25
    );
    if (generated.length >= 5) return generated;
  } catch (err: any) {
    console.warn('[community/auto-tags] LLM fallback triggered:', err?.message || err);
  }

  // Fallback: match against canonical vocabulary + normalize existing tags
  const fallback = fallbackMatchTaxonomyTags(
    parts,
    [...existing, ...(input.tags || []).map((t) => normalizeTaxonomyTag(t)).filter(Boolean)]
  );
  return fallback;
}
