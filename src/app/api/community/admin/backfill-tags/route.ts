import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { isModerator, requireCommunityUser } from '@/lib/community/server-auth';
import { generateJson, Type } from '@/lib/ai/gemini-json';
import { UPSC_TAXONOMY_TAGS, sanitizeTaxonomyTags } from '@/lib/community/taxonomy';
import { recomputeRelatedForPost } from '@/lib/community/matching';
import type { CommunityPost } from '@/lib/community/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const TAG_SCHEMA = {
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
 * POST /api/community/admin/backfill-tags
 * Admin/mod-only bounded batch backfill: assigns 20-25 normalized taxonomy_tags
 * to legacy active public posts missing them, then recomputes related_posts.
 */
export async function POST(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const viewer = await requireCommunityUser(req);
    if (!isModerator(viewer)) {
      return NextResponse.json({ error: 'Moderator access required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const batchLimit = Math.min(Math.max(Number(body?.limit || 5), 1), 8);

    let snap;
    try {
      snap = await adminDb
        .collection('community_posts')
        .where('status', '==', 'active')
        .orderBy('created_at_ms', 'desc')
        .limit(250)
        .get();
    } catch {
      snap = await adminDb
        .collection('community_posts')
        .where('status', '==', 'active')
        .limit(250)
        .get();
    }

    const legacyPosts = (snap.docs
      .map((d: any) => ({ id: d.id, ...d.data() })) as CommunityPost[])
      .filter(
        (p: CommunityPost) =>
          p.visibility !== 'private' &&
          (!Array.isArray(p.taxonomy_tags) || p.taxonomy_tags.length < 20)
      );

    const batch = legacyPosts.slice(0, batchLimit);
    let processed = 0;
    const errors: string[] = [];

    for (const post of batch) {
      try {
        const text = [
          `Title: ${post.title || ''}`,
          `GS Tag: ${post.gs_tag || ''}`,
          `Summary: ${post.summary || ''}`,
          `Takeaways: ${(post.takeaways_json || []).join(' | ')}`,
          `Existing tags: ${(post.tags || []).join(', ')}`,
          post.mains_analysis?.background ? `Background: ${post.mains_analysis.background}` : '',
          post.mains_analysis?.static_links?.length
            ? `Static links: ${post.mains_analysis.static_links.join(', ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n');

        const result = await generateJson<{ taxonomy_tags: string[] }>({
          prompt: `Assign 20 to 25 normalized lowercase canonical UPSC taxonomy slugs for this post. Choose primarily from this controlled vocabulary:\n[${UPSC_TAXONOMY_TAGS.join(', ')}]\n\nPOST:\n${text}`,
          schema: TAG_SCHEMA,
          maxOutputTokens: 650,
          temperature: 0.2,
          thinkingBudget: 0,
        });

        const taxTags = sanitizeTaxonomyTags(result.data?.taxonomy_tags, post.tags || [], 25);
        await adminDb
          .collection('community_posts')
          .doc(post.id)
          .update({ taxonomy_tags: taxTags });

        await recomputeRelatedForPost(post.id);
        processed += 1;
      } catch (err: any) {
        errors.push(`${post.id}: ${err?.message || 'failed'}`);
      }
    }

    return NextResponse.json({
      success: true,
      processed,
      remaining: Math.max(0, legacyPosts.length - processed),
      total_legacy: legacyPosts.length,
      errors,
    });
  } catch (err: any) {
    const status = err?.status || 500;
    return NextResponse.json(
      { error: status >= 500 ? 'Backfill failed.' : err?.message },
      { status }
    );
  }
}
