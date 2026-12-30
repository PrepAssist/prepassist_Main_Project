import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { normalizeTaxonomyTag } from './taxonomy';
import type { CommunityPost, GsTag, RelatedPostRef } from './types';

export interface MatchCandidate {
  id: string;
  gs_tag?: GsTag | string;
  tags?: string[];
  taxonomy_tags?: string[];
  status?: string;
  visibility?: string;
  created_at_ms?: number;
  related_posts?: RelatedPostRef[];
  dismissed_related_ids?: string[];
}

export const RELATED_THRESHOLD = 0.60;
export const SIMILAR_THRESHOLD = 0.50;
export const MAX_RELATED_POSTS = 5;
export const MAX_SCAN_CANDIDATES = 250;

/**
 * Collects unique normalized tags from both matching tier (taxonomy_tags)
 * and reader hashtags (tags).
 */
export function getNormalizedTagSet(post: Pick<MatchCandidate, 'tags' | 'taxonomy_tags'>): Set<string> {
  const set = new Set<string>();
  const combined = [
    ...(Array.isArray(post.taxonomy_tags) ? post.taxonomy_tags : []),
    ...(Array.isArray(post.tags) ? post.tags : []),
  ];
  for (const raw of combined) {
    const norm = normalizeTaxonomyTag(raw);
    if (norm) set.add(norm);
  }
  return set;
}

/**
 * Hybrid containment + Dice score with GS paper bonus:
 *   tagScore = 0.6 * (|A ∩ B| / min(|A|, |B|)) + 0.4 * (2|A ∩ B| / (|A| + |B|))
 *   score    = min(1, round(tagScore * 0.90 + (sameGsTag ? 0.10 : 0), 3))
 */
export function computeRelatedScore(a: MatchCandidate, b: MatchCandidate): number {
  if (!a || !b || a.id === b.id) return 0;

  const setA = getNormalizedTagSet(a);
  const setB = getNormalizedTagSet(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let overlap = 0;
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const tag of smaller) {
    if (larger.has(tag)) overlap += 1;
  }
  if (overlap === 0) return 0;

  const containment = overlap / smaller.size;
  const dice = (2 * overlap) / (setA.size + setB.size);
  const tagScore = 0.6 * containment + 0.4 * dice;
  const gsBonus = a.gs_tag && b.gs_tag && a.gs_tag === b.gs_tag ? 0.10 : 0;

  const raw = Math.min(1, tagScore * 0.90 + gsBonus);
  return Math.round(raw * 1000) / 1000;
}

/**
 * Ranks candidate posts against `target`:
 * - Returns up to `limit` posts with `score >= 0.60` (`tier: 'related'`).
 * - Only if ZERO posts hit 0.60, falls back to up to `limit` posts in `[0.50, 0.60)` (`tier: 'similar'`).
 */
export function rankRelatedPosts(
  target: MatchCandidate,
  candidates: MatchCandidate[],
  dismissedIds: string[] = [],
  limit = MAX_RELATED_POSTS
): RelatedPostRef[] {
  const dismissedSet = new Set(dismissedIds);
  const related: Array<RelatedPostRef & { created_at_ms: number }> = [];
  const similar: Array<RelatedPostRef & { created_at_ms: number }> = [];

  for (const cand of candidates) {
    if (!cand || !cand.id || cand.id === target.id) continue;
    if (dismissedSet.has(cand.id)) continue;
    if (cand.status !== 'active') continue;
    if (cand.visibility === 'private') continue;

    const score = computeRelatedScore(target, cand);
    if (score >= RELATED_THRESHOLD) {
      related.push({
        post_id: cand.id,
        score,
        tier: 'related',
        created_at_ms: Number(cand.created_at_ms || 0),
      });
    } else if (score >= SIMILAR_THRESHOLD) {
      similar.push({
        post_id: cand.id,
        score,
        tier: 'similar',
        created_at_ms: Number(cand.created_at_ms || 0),
      });
    }
  }

  const sortFn = (
    x: RelatedPostRef & { created_at_ms: number },
    y: RelatedPostRef & { created_at_ms: number }
  ) => {
    if (y.score !== x.score) return y.score - x.score;
    return y.created_at_ms - x.created_at_ms;
  };

  const chosen = (related.length > 0 ? related : similar).sort(sortFn).slice(0, limit);
  return chosen.map(({ post_id, score, tier }) => ({ post_id, score, tier }));
}

/**
 * Recomputes `related_posts` for `postId` and incrementally refreshes reverse edges
 * on any existing active public post scoring >= 0.50 against it.
 */
export async function recomputeRelatedForPost(postId: string): Promise<RelatedPostRef[]> {
  if (!adminDb || !postId) return [];

  const targetSnap = await adminDb.collection('community_posts').doc(postId).get();
  if (!targetSnap.exists) return [];

  const target = { id: targetSnap.id, ...targetSnap.data() } as CommunityPost;
  const isTargetVisible = target.status === 'active' && target.visibility !== 'private';

  // Bounded candidate scan of recent active public posts
  let candidateDocs: MatchCandidate[] = [];
  try {
    const snap = await adminDb
      .collection('community_posts')
      .where('status', '==', 'active')
      .where('visibility', '==', 'public')
      .orderBy('created_at_ms', 'desc')
      .limit(MAX_SCAN_CANDIDATES)
      .get();
    candidateDocs = snap.docs.map((d: any) => ({
      id: d.id,
      gs_tag: d.data().gs_tag,
      tags: d.data().tags,
      taxonomy_tags: d.data().taxonomy_tags,
      status: d.data().status,
      visibility: d.data().visibility,
      created_at_ms: d.data().created_at_ms,
      related_posts: Array.isArray(d.data().related_posts) ? d.data().related_posts : [],
      dismissed_related_ids: Array.isArray(d.data().dismissed_related_ids)
        ? d.data().dismissed_related_ids
        : [],
    }));
  } catch {
    // Fallback if composite index hasn't been deployed yet
    const snap = await adminDb
      .collection('community_posts')
      .where('status', '==', 'active')
      .limit(MAX_SCAN_CANDIDATES)
      .get();
    candidateDocs = (snap.docs
      .map((d: any) => ({
        id: d.id,
        gs_tag: d.data().gs_tag,
        tags: d.data().tags,
        taxonomy_tags: d.data().taxonomy_tags,
        status: d.data().status,
        visibility: d.data().visibility,
        created_at_ms: d.data().created_at_ms,
        related_posts: Array.isArray(d.data().related_posts) ? d.data().related_posts : [],
        dismissed_related_ids: Array.isArray(d.data().dismissed_related_ids)
          ? d.data().dismissed_related_ids
          : [],
      })) as MatchCandidate[])
      .filter((p: MatchCandidate) => p.visibility !== 'private');
  }

  // Ensure target is present in candidateDocs if it is active & public (even if older than top 250)
  if (isTargetVisible && !candidateDocs.some((c) => c.id === target.id)) {
    candidateDocs.push({
      id: target.id,
      gs_tag: target.gs_tag,
      tags: target.tags,
      taxonomy_tags: target.taxonomy_tags,
      status: target.status,
      visibility: target.visibility,
      created_at_ms: target.created_at_ms,
    });
  }

  const batch = adminDb.batch();

  if (!isTargetVisible) {
    // Clear target's own related list AND remove stale references from other posts (zero extra reads)
    batch.update(targetSnap.ref, { related_posts: [] });
    let cleaned = 0;
    for (const cand of candidateDocs) {
      if (cand.id === target.id || cleaned >= 40) continue;
      if (Array.isArray(cand.related_posts) && cand.related_posts.some((r) => r?.post_id === target.id)) {
        const updatedCandRelated = rankRelatedPosts(
          cand,
          candidateDocs,
          Array.isArray(cand.dismissed_related_ids) ? cand.dismissed_related_ids : []
        );
        batch.update(adminDb.collection('community_posts').doc(cand.id), {
          related_posts: updatedCandRelated,
        });
        cleaned += 1;
      }
    }
    await batch.commit();
    return [];
  }

  const targetRelated = rankRelatedPosts(
    target,
    candidateDocs,
    Array.isArray(target.dismissed_related_ids) ? target.dismissed_related_ids : []
  );
  batch.update(targetSnap.ref, { related_posts: targetRelated });

  // Batch-fetch reverse match candidates: include BOTH newly matching (>=0.50) AND previously linked posts
  const reverseIds = candidateDocs
    .filter(
      (cand) =>
        cand.id !== target.id &&
        (computeRelatedScore(target, cand) >= SIMILAR_THRESHOLD ||
          (Array.isArray(cand.related_posts) &&
            cand.related_posts.some((r) => r?.post_id === target.id)))
    )
    .slice(0, 40)
    .map((cand) => cand.id);

  if (reverseIds.length > 0) {
    const reverseSnaps = await adminDb.getAll(
      ...reverseIds.map((cid) => adminDb!.collection('community_posts').doc(cid))
    );
    for (const candSnap of reverseSnaps) {
      if (!candSnap.exists) continue;
      const candData = candSnap.data() as Partial<CommunityPost>;
      if (candData.status !== 'active' || candData.visibility === 'private') continue;

      const updatedCandRelated = rankRelatedPosts(
        { id: candSnap.id, ...candData },
        candidateDocs,
        Array.isArray(candData.dismissed_related_ids) ? candData.dismissed_related_ids : []
      );
      batch.update(candSnap.ref, { related_posts: updatedCandRelated });
    }
  }

  await batch.commit();
  return targetRelated;
}

/**
 * Safely updates `cited_by_count` on referenced posts when `pinned_resource_ids` change.
 * Uses transactions so counts never drop below 0.
 */
export async function updateCitedByCounts(
  prevIds: string[] = [],
  nextIds: string[] = []
): Promise<void> {
  if (!adminDb) return;

  const prevSet = new Set(prevIds.filter(Boolean));
  const nextSet = new Set(nextIds.filter(Boolean));

  const added = [...nextSet].filter((id) => !prevSet.has(id));
  const removed = [...prevSet].filter((id) => !nextSet.has(id));

  await Promise.all([
    ...added.map(async (id) => {
      try {
        const ref = adminDb!.collection('community_posts').doc(id);
        await adminDb!.runTransaction(async (tx: any) => {
          const snap = await tx.get(ref);
          if (!snap.exists) return;
          const data = snap.data();
          if (data?.status !== 'active' || data?.visibility === 'private') return;
          tx.update(ref, { cited_by_count: FieldValue.increment(1) });
        });
      } catch (err: any) {
        console.error('[matching/updateCitedByCounts] increment failed:', id, err?.message || err);
      }
    }),
    ...removed.map(async (id) => {
      try {
        const ref = adminDb!.collection('community_posts').doc(id);
        await adminDb!.runTransaction(async (tx: any) => {
          const snap = await tx.get(ref);
          if (!snap.exists) return;
          const current = Number(snap.data()?.cited_by_count || 0);
          tx.update(ref, { cited_by_count: Math.max(0, current - 1) });
        });
      } catch (err: any) {
        console.error('[matching/updateCitedByCounts] decrement failed:', id, err?.message || err);
      }
    }),
  ]);
}
