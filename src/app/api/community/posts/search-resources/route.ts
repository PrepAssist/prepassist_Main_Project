import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { computeRelatedScore } from '@/lib/community/matching';
import { sanitizeTaxonomyTags } from '@/lib/community/taxonomy';
import type { CommunityPost, GsTag } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

/**
 * GET /api/community/posts/search-resources?q=...&excludeId=...&tags=...&gs_tag=...
 * Returns ONLY active public posts (never drafts/private/removed/flagged) for
 * pinning as resources inside the composer.
 */
export async function GET(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    await requireCommunityUser(req);

    const { searchParams } = req.nextUrl;
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const excludeId = (searchParams.get('excludeId') || '').trim();
    const gsTag = (searchParams.get('gs_tag') || '').trim() as GsTag;
    const tagsParam = (searchParams.get('tags') || '').trim();
    const seedTags = tagsParam ? sanitizeTaxonomyTags(tagsParam, [], 15) : [];

    let candidates: CommunityPost[] = [];
    try {
      const snap = await adminDb
        .collection('community_posts')
        .where('status', '==', 'active')
        .where('visibility', '==', 'public')
        .orderBy('created_at_ms', 'desc')
        .limit(150)
        .get();
      candidates = snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as CommunityPost[];
    } catch {
      const snap = await adminDb
        .collection('community_posts')
        .where('status', '==', 'active')
        .limit(150)
        .get();
      candidates = (snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as CommunityPost[]).filter(
        (p) => p.visibility !== 'private'
      );
    }

    const virtualTarget = {
      id: excludeId || '__draft__',
      gs_tag: gsTag || undefined,
      taxonomy_tags: seedTags,
      tags: seedTags,
    };

    const scored = candidates
      .filter((p) => p.id !== excludeId && p.status === 'active' && p.visibility !== 'private')
      .map((p) => {
        const score = seedTags.length > 0 ? computeRelatedScore(virtualTarget, p) : 0;
        const haystack = [
          p.title || '',
          p.summary || '',
          p.author_handle || '',
          p.gs_tag || '',
          ...(Array.isArray(p.tags) ? p.tags : []),
          ...(Array.isArray(p.taxonomy_tags) ? p.taxonomy_tags : []),
        ]
          .join(' ')
          .toLowerCase();
        const matchesQuery = !q || haystack.includes(q);
        return { post: p, score, matchesQuery };
      })
      .filter((item) => item.matchesQuery)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.post.created_at_ms || 0) - (a.post.created_at_ms || 0);
      })
      .slice(0, 15)
      .map(({ post, score }) => ({
        id: post.id,
        title: post.title,
        summary: post.summary,
        gs_tag: post.gs_tag,
        author_handle: post.author_handle,
        created_at: post.created_at,
        upvote_count: Number(post.upvote_count || 0),
        score,
      }));

    return NextResponse.json({ success: true, resources: scored });
  } catch (err: any) {
    const status = err?.status || 500;
    return NextResponse.json(
      { error: status >= 500 ? 'Failed to search resources.' : err?.message },
      { status }
    );
  }
}
