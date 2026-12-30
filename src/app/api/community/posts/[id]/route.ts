import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import {
  deleteStorageCoverByUrl,
  getOptionalCommunityUser,
  isModerator,
  isOwnedStorageCoverUrl,
  requireCommunityUser,
  sanitizeCommentForViewer,
  sanitizePostForViewer,
} from '@/lib/community/server-auth';
import { detectSpamFlags } from '@/lib/community/moderation';
import { sanitizeTaxonomyTags } from '@/lib/community/taxonomy';
import { autoGenerateTaxonomyTags } from '@/lib/community/auto-tags';
import { getOwnerActiveUltimateStatus } from '@/lib/community/channels';
import { recomputeRelatedForPost, updateCitedByCounts } from '@/lib/community/matching';
import {
  GS_TAGS,
  PRESET_COVERS,
  isValidFirestoreId,
  parseHashtags,
  safeExternalUrl,
  type CommunityComment,
  type CommunityPost,
  type CoverType,
  type DepthContext,
  type GsTag,
  type MainsAnalysis,
  type PostStatus,
  type PostVisibility,
  type RelatedPostRef,
  type ResolvedResourceCard,
} from '@/lib/community/types';

const PRESET_URL_SET = new Set(PRESET_COVERS.map((c) => c.url));

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const { id } = await context.params;
    if (!isValidFirestoreId(id)) {
      return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
    }

    const viewer = await getOptionalCommunityUser(req);
    const mod = isModerator(viewer);

    const postSnap = await adminDb.collection('community_posts').doc(id).get();
    if (!postSnap.exists) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }

    const postData = { id: postSnap.id, ...postSnap.data() } as CommunityPost;

    if (postData.status === 'removed' && !mod && viewer?.uid !== postData.author_id) {
      return NextResponse.json({ error: 'This post has been removed.' }, { status: 404 });
    }
    if (postData.status === 'draft' && viewer?.uid !== postData.author_id) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }
    if (postData.status === 'flagged' && !mod && viewer?.uid !== postData.author_id) {
      return NextResponse.json(
        { error: 'This post is currently under moderator review.' },
        { status: 403 }
      );
    }
    if (postData.visibility === 'private' && !mod && viewer?.uid !== postData.author_id) {
      return NextResponse.json(
        { error: 'Post not found.' },
        { status: 404 }
      );
    }

    // Fetch comments (bounded)
    let rawComments: CommunityComment[] = [];
    try {
      const commentsSnap = await adminDb
        .collection('community_comments')
        .where('post_id', '==', id)
        .orderBy('created_at_ms', 'asc')
        .limit(200)
        .get();
      rawComments = commentsSnap.docs.map((d: any) => ({
        id: d.id,
        ...d.data(),
      })) as CommunityComment[];
    } catch {
      const commentsSnap = await adminDb
        .collection('community_comments')
        .where('post_id', '==', id)
        .limit(200)
        .get();
      rawComments = (commentsSnap.docs.map((d: any) => ({
        id: d.id,
        ...d.data(),
      })) as CommunityComment[]).sort((a, b) => (a.created_at_ms || 0) - (b.created_at_ms || 0));
    }

    const visibleComments = rawComments.filter(
      (c) => c.status === 'active' || (mod && c.status === 'flagged')
    );

    // Check viewer upvotes, bookmarks, restacks, and follow state
    let postUpvoted = false;
    let postBookmarked = false;
    let postRestacked = false;
    let isFollowingAuthor = false;
    const commentUpvotedSet = new Set<string>();
    if (viewer) {
      const refs = [
        adminDb.collection('community_upvotes').doc(`${viewer.uid}_post_${id}`),
        adminDb.collection('community_bookmarks').doc(`${viewer.uid}_${id}`),
        adminDb.collection('community_restacks').doc(`${viewer.uid}_${id}`),
        adminDb.collection('community_follows').doc(`${viewer.uid}_${postData.author_id}`),
        ...visibleComments.map((c) =>
          adminDb.collection('community_upvotes').doc(`${viewer.uid}_comment_${c.id}`)
        ),
      ];
      const snaps = await adminDb.getAll(...refs);
      postUpvoted = snaps[0]?.exists || false;
      postBookmarked = snaps[1]?.exists || false;
      postRestacked = snaps[2]?.exists || false;
      isFollowingAuthor = viewer.uid !== postData.author_id && (snaps[3]?.exists || false);
      snaps.slice(4).forEach((s: any, idx: number) => {
        if (s.exists) commentUpvotedSet.add(visibleComments[idx].id);
      });
    }

    // Assemble 1-level nested comment tree — preserve active replies even if parent was removed!
    const topLevelMap = new Map<string, CommunityComment>();
    const topLevelOrder: string[] = [];
    const replyMap = new Map<string, CommunityComment[]>();

    for (const c of visibleComments) {
      const enriched: CommunityComment = sanitizeCommentForViewer(
        {
          ...c,
          upvote_count: Number(c.upvote_count || 0),
          viewer_has_upvoted: commentUpvotedSet.has(c.id),
        },
        mod
      );
      if (c.parent_id) {
        const list = replyMap.get(c.parent_id) || [];
        list.push(enriched);
        replyMap.set(c.parent_id, list);
      } else {
        topLevelMap.set(c.id, { ...enriched, replies: [] });
        topLevelOrder.push(c.id);
      }
    }

    // If a parent comment was removed but still has active replies, insert a redacted placeholder
    for (const [parentId, replies] of replyMap.entries()) {
      if (!topLevelMap.has(parentId) && replies.length > 0) {
        const removedParent = rawComments.find((rc) => rc.id === parentId);
        topLevelMap.set(parentId, {
          id: parentId,
          post_id: id,
          author_id: '',
          author_handle: 'removed',
          author_target_year: 0,
          parent_id: null,
          body: '[Comment removed]',
          upvote_count: 0,
          status: 'removed',
          created_at: removedParent?.created_at || replies[0].created_at,
          created_at_ms: removedParent?.created_at_ms || replies[0].created_at_ms,
          viewer_has_upvoted: false,
          replies,
        });
        topLevelOrder.push(parentId);
      }
    }

    const topLevel: CommunityComment[] = topLevelOrder
      .map((cid) => {
        const node = topLevelMap.get(cid)!;
        return { ...node, replies: replyMap.get(cid) || node.replies || [] };
      })
      .sort((a, b) => (a.created_at_ms || 0) - (b.created_at_ms || 0));

    // Resolve pinned resources (strictly public & active; placeholder if unavailable)
    const pinnedIds = Array.isArray(postData.pinned_resource_ids) ? postData.pinned_resource_ids.slice(0, 5) : [];
    const dismissedSet = new Set(Array.isArray(postData.dismissed_related_ids) ? postData.dismissed_related_ids : []);
    const relatedRefs: RelatedPostRef[] = Array.isArray(postData.related_posts)
      ? postData.related_posts.filter((r) => r && r.post_id && !dismissedSet.has(r.post_id)).slice(0, 5)
      : [];

    const lookupIds = Array.from(new Set([...pinnedIds, ...relatedRefs.map((r) => r.post_id)]));
    const lookupMap = new Map<string, CommunityPost>();
    if (lookupIds.length > 0) {
      const snaps = await adminDb.getAll(
        ...lookupIds.map((pid) => adminDb.collection('community_posts').doc(pid))
      );
      for (const s of snaps) {
        if (s.exists) {
          lookupMap.set(s.id, { id: s.id, ...s.data() } as CommunityPost);
        }
      }
    }

    const resolvedPinnedResources: ResolvedResourceCard[] = pinnedIds.map((pid) => {
      const target = lookupMap.get(pid);
      if (!target || target.status !== 'active' || target.visibility === 'private') {
        return { post_id: pid, unavailable: true };
      }
      return {
        post_id: pid,
        unavailable: false,
        title: target.title,
        summary: target.summary,
        gs_tag: target.gs_tag,
        author_handle: target.author_handle,
        created_at: target.created_at,
      };
    });

    const resolvedRelatedPosts: ResolvedResourceCard[] = relatedRefs
      .map((ref) => {
        const target = lookupMap.get(ref.post_id);
        if (!target || target.status !== 'active' || target.visibility === 'private') {
          return null;
        }
        return {
          post_id: ref.post_id,
          unavailable: false,
          title: target.title,
          summary: target.summary,
          gs_tag: target.gs_tag,
          author_handle: target.author_handle,
          created_at: target.created_at,
          score: ref.score,
          tier: ref.tier,
        } as ResolvedResourceCard;
      })
      .filter(Boolean) as ResolvedResourceCard[];

    // Fetch up to 5 public backlinks ("Cited in X posts")
    let citedByPosts: ResolvedResourceCard[] = [];
    if (postData.status === 'active' && postData.visibility !== 'private') {
      try {
        const citedSnap = await adminDb
          .collection('community_posts')
          .where('pinned_resource_ids', 'array-contains', id)
          .where('status', '==', 'active')
          .limit(10)
          .get();
        citedByPosts = (citedSnap.docs
          .map((d: any) => ({ id: d.id, ...d.data() })) as CommunityPost[])
          .filter((p: CommunityPost) => p.visibility !== 'private')
          .slice(0, 5)
          .map((p: CommunityPost) => ({
            post_id: p.id,
            unavailable: false,
            title: p.title,
            summary: p.summary,
            gs_tag: p.gs_tag,
            author_handle: p.author_handle,
            created_at: p.created_at,
          }));
      } catch {
        // non-fatal if composite index hasn't been deployed yet
      }
    }

    return NextResponse.json({
      success: true,
      post: sanitizePostForViewer(
        {
          ...postData,
          restack_count: Number(postData.restack_count || 0),
          view_count: Number(postData.view_count || 0),
          cited_by_count: Number(postData.cited_by_count || citedByPosts.length || 0),
          viewer_has_upvoted: postUpvoted,
          viewer_has_bookmarked: postBookmarked,
          viewer_has_restacked: postRestacked,
          viewer_is_following_author: isFollowingAuthor,
        },
        mod
      ),
      comments: topLevel,
      resolved_pinned_resources: resolvedPinnedResources,
      resolved_related_posts: resolvedRelatedPosts,
      cited_by_posts: citedByPosts,
      is_moderator: mod,
      is_author: Boolean(viewer && viewer.uid === postData.author_id),
      can_delete: Boolean(viewer && (viewer.uid === postData.author_id || mod)),
    });
  } catch (err: any) {
    console.error('[community/posts/[id] GET] Error:', err?.message || err);
    return NextResponse.json(
      { error: 'Failed to load post.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCommunityUser(req);
    const { id } = await context.params;
    if (!isValidFirestoreId(id)) {
      return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
    }

    const postRef = adminDb.collection('community_posts').doc(id);
    let coverUrlToDelete: string | null = null;
    let prevPinnedIds: string[] = [];

    await adminDb.runTransaction(async (tx: any) => {
      const snap = await tx.get(postRef);
      if (!snap.exists) {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }
      const post = snap.data() as CommunityPost;
      // Drafts are strictly private to their author (even moderators cannot delete another user's draft)
      if (post.status === 'draft' && post.author_id !== user.uid) {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }
      if (post.author_id !== user.uid && !isModerator(user)) {
        throw Object.assign(new Error('You do not have permission to delete this post.'), { status: 403 });
      }

      const wasPublicActive = post.status === 'active' && post.visibility !== 'private';
      if (wasPublicActive && Array.isArray(post.pinned_resource_ids)) {
        prevPinnedIds = post.pinned_resource_ids;
      }
      // All reads MUST happen before any writes in a Firestore transaction
      const pRef = wasPublicActive && post.author_id
        ? adminDb.collection('community_profiles').doc(post.author_id)
        : null;
      const cRef = wasPublicActive && post.channel_id
        ? adminDb.collection('community_channels').doc(post.channel_id)
        : null;
      const [pSnap, cSnap] = await Promise.all([
        pRef ? tx.get(pRef) : Promise.resolve(null),
        cRef ? tx.get(cRef) : Promise.resolve(null),
      ]);

      tx.update(postRef, { status: 'removed', is_pinned: false });
      if (pRef && pSnap?.exists) {
        tx.update(pRef, {
          post_count: Math.max(0, Number(pSnap.data()?.post_count || 0) - 1),
        });
      }
      if (cRef && cSnap?.exists) {
        tx.update(cRef, {
          post_count: Math.max(0, Number(cSnap.data()?.post_count || 0) - 1),
        });
      }
      if (post.cover_type === 'user_upload' && post.cover_image_url) {
        coverUrlToDelete = post.cover_image_url;
      }
    });

    await Promise.all([
      coverUrlToDelete ? deleteStorageCoverByUrl(coverUrlToDelete) : Promise.resolve(),
      prevPinnedIds.length > 0 ? updateCitedByCounts(prevPinnedIds, []) : Promise.resolve(),
      recomputeRelatedForPost(id).catch((e) =>
        console.error('[community/posts DELETE] reverse related cleanup error:', e?.message || e)
      ),
    ]);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to remove post.' },
      { status: err?.status || 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCommunityUser(req);
    const { id } = await context.params;
    if (!isValidFirestoreId(id)) {
      return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const postRef = adminDb.collection('community_posts').doc(id);

    let shouldRecomputeRelated = false;
    let prevPinnedForDelta: string[] = [];
    let nextPinnedForDelta: string[] = [];
    let coverUrlToDeleteAfterReplace: string | null = null;
    let finalVisibility: PostVisibility = 'public';
    let finalStatus: PostStatus = 'active';

    if (
      body?.status === 'active' &&
      !isModerator(user)
    ) {
      const checkSnap = await postRef.get();
      if (checkSnap.exists) {
        const checkPost = checkSnap.data() as CommunityPost;
        const clearingChannel =
          body?.channel_id !== undefined &&
          (body.channel_id === null || String(body.channel_id).trim() === '');
        if (checkPost.status === 'draft' && checkPost.channel_id && !clearingChannel) {
          const plan = await getOwnerActiveUltimateStatus(user.uid);
          if (!plan.is_ultimate) {
            return NextResponse.json(
              {
                error: 'Your Ultimate plan has expired. Renew to publish into your channel.',
                upgrade_required: true,
              },
              { status: 403 }
            );
          }
        }
      }
    }

    await adminDb.runTransaction(async (tx: any) => {
      const snap = await tx.get(postRef);
      if (!snap.exists) {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }
      const post = snap.data() as CommunityPost;
      const isAuthor = post.author_id === user.uid;
      const mod = isModerator(user);

      // Drafts and private posts are strictly private to their author (mods cannot edit/overwrite another user's private post or cover)
      if ((post.status === 'draft' || post.visibility === 'private') && !isAuthor) {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }
      if (!isAuthor && !mod) {
        throw Object.assign(new Error('You do not have permission to edit this post.'), {
          status: 403,
        });
      }
      if (post.status === 'removed') {
        throw Object.assign(new Error('Removed posts cannot be edited.'), { status: 400 });
      }

      const prevVisibility: PostVisibility = post.visibility === 'private' ? 'private' : 'public';
      const prevStatus: PostStatus = post.status;
      const nextVisibility: PostVisibility =
        body?.visibility === 'private'
          ? 'private'
          : body?.visibility === 'public'
          ? 'public'
          : prevVisibility;

      // Prevent moderators from forcibly exposing another user's private post
      if (prevVisibility === 'private' && nextVisibility === 'public' && !isAuthor) {
        throw Object.assign(
          new Error('Only the author can make a private post public.'),
          { status: 403 }
        );
      }

      const requestedStatus: PostStatus =
        body?.status === 'draft'
          ? 'draft'
          : body?.status === 'active'
          ? 'active'
          : prevStatus;

      if (requestedStatus === 'draft' && prevStatus !== 'draft') {
        throw Object.assign(new Error('Published posts cannot be reverted to draft.'), { status: 400 });
      }
      // Prevent non-moderators from self-unflagging a flagged post
      if (prevStatus === 'flagged' && requestedStatus === 'active' && !mod) {
        throw Object.assign(
          new Error('Flagged posts require moderator review before they can be published.'),
          { status: 403 }
        );
      }
      if (
        ((prevStatus === 'draft' && requestedStatus === 'active') ||
          (nextVisibility === 'public' && requestedStatus === 'active')) &&
        user.profile.is_muted &&
        !mod
      ) {
        throw Object.assign(
          new Error('Your account is temporarily muted from publishing posts.'),
          { status: 403 }
        );
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const updates: Record<string, any> = {
        updated_at: nowIso,
        updated_at_ms: nowMs,
      };

      if (typeof body?.title === 'string') {
        updates.title = body.title.trim().slice(0, 200);
      }
      if (typeof body?.summary === 'string') {
        updates.summary = body.summary.trim().slice(0, 1500);
      }
      if (typeof body?.discussion_prompt === 'string') {
        updates.discussion_prompt = body.discussion_prompt.trim().slice(0, 1000);
      }
      if (typeof body?.notes === 'string') {
        updates.notes = body.notes.trim().slice(0, 3000);
      }
      if (body?.source_url !== undefined) {
        updates.source_url = safeExternalUrl(body.source_url);
      }
      if (Array.isArray(body?.takeaways)) {
        updates.takeaways_json = body.takeaways
          .map((x: unknown) => String(x || '').trim().slice(0, 400))
          .filter(Boolean)
          .slice(0, 5);
      }

      // Validate merged required fields whenever transitioning to / remaining active
      if (requestedStatus === 'active') {
        const mergedTitleCheck = String(updates.title ?? post.title ?? '').trim();
        const mergedSummaryCheck = String(updates.summary ?? post.summary ?? '').trim();
        const mergedTakeawaysCheck = Array.isArray(updates.takeaways_json ?? post.takeaways_json)
          ? (updates.takeaways_json ?? post.takeaways_json)
          : [];
        if (mergedTitleCheck.length < 6 || mergedTitleCheck.length > 200) {
          throw Object.assign(new Error('Headline must be between 6 and 200 characters.'), { status: 400 });
        }
        if (mergedSummaryCheck.length < 20 || mergedSummaryCheck.length > 1500) {
          throw Object.assign(new Error('Summary must be between 20 and 1500 characters.'), { status: 400 });
        }
        if (mergedTakeawaysCheck.length === 0) {
          throw Object.assign(new Error('Please include at least 1 key takeaway bullet.'), { status: 400 });
        }
      }

      // Cover image updates (with ownership & rights validation)
      if (body?.cover_type !== undefined || body?.cover_image_url !== undefined) {
        const reqCoverType: CoverType =
          body?.cover_type === 'user_upload' ? 'user_upload' : 'preset';
        const reqCoverUrl = String(body?.cover_image_url || '').trim();
        const rightsConfirmed = Boolean(body?.rights_confirmed);

        if (reqCoverType === 'user_upload') {
          const isUnchangedExisting =
            post.cover_type === 'user_upload' && reqCoverUrl === post.cover_image_url;
          if (!isUnchangedExisting) {
            if (!rightsConfirmed) {
              throw Object.assign(
                new Error('You must confirm rights to upload a custom cover image.'),
                { status: 400 }
              );
            }
            if (!isOwnedStorageCoverUrl(reqCoverUrl, user.uid)) {
              throw Object.assign(
                new Error('Custom cover image must be uploaded through the Community cover uploader.'),
                { status: 400 }
              );
            }
            if (post.cover_type === 'user_upload' && post.cover_image_url) {
              coverUrlToDeleteAfterReplace = post.cover_image_url;
            }
          }
          updates.cover_type = 'user_upload';
          updates.cover_image_url = reqCoverUrl;
        } else if (PRESET_URL_SET.has(reqCoverUrl)) {
          if (post.cover_type === 'user_upload' && post.cover_image_url) {
            coverUrlToDeleteAfterReplace = post.cover_image_url;
          }
          updates.cover_type = 'preset';
          updates.cover_image_url = reqCoverUrl;
        }
      }

      if (body?.gs_tag && GS_TAGS.includes(body.gs_tag)) {
        updates.gs_tag = body.gs_tag as GsTag;
        if (body.gs_tag !== post.gs_tag) shouldRecomputeRelated = true;
      }
      if (body?.tags !== undefined) {
        updates.tags = parseHashtags(body.tags);
        shouldRecomputeRelated = true;
      }
      if (body?.taxonomy_tags !== undefined) {
        const visTags = updates.tags ?? post.tags ?? [];
        updates.taxonomy_tags = sanitizeTaxonomyTags(body.taxonomy_tags, visTags, 25);
        shouldRecomputeRelated = true;
      }
      if (body?.mains_analysis && typeof body.mains_analysis === 'object') {
        const ma = body.mains_analysis;
        updates.mains_analysis = {
          background: String(ma.background || '').trim().slice(0, 1200),
          arguments_for: Array.isArray(ma.arguments_for)
            ? ma.arguments_for.map((x: unknown) => String(x || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
            : [],
          challenges: Array.isArray(ma.challenges)
            ? ma.challenges.map((x: unknown) => String(x || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
            : [],
          way_forward: Array.isArray(ma.way_forward)
            ? ma.way_forward.map((x: unknown) => String(x || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
            : [],
          static_links: Array.isArray(ma.static_links)
            ? ma.static_links.map((x: unknown) => String(x || '').trim().slice(0, 120)).filter(Boolean).slice(0, 8)
            : [],
        } as MainsAnalysis;
      }
      if (body?.depth_context && typeof body.depth_context === 'object') {
        const dc = body.depth_context;
        updates.depth_context = {
          explainer_paragraphs: Array.isArray(dc.explainer_paragraphs)
            ? dc.explainer_paragraphs.map((x: unknown) => String(x || '').trim().slice(0, 1200)).filter(Boolean).slice(0, 6)
            : [],
          prelims_facts: Array.isArray(dc.prelims_facts)
            ? dc.prelims_facts.map((x: unknown) => String(x || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
            : [],
          data_committees: Array.isArray(dc.data_committees)
            ? dc.data_committees.map((x: unknown) => String(x || '').trim().slice(0, 300)).filter(Boolean).slice(0, 6)
            : [],
        } as DepthContext;
      }
      if (Array.isArray(body?.dismissed_related_ids)) {
        updates.dismissed_related_ids = Array.from(
          new Set(
            body.dismissed_related_ids
              .map((x: unknown) => String(x || '').trim())
              .filter((x: string) => isValidFirestoreId(x))
          )
        ).slice(0, 50);
        shouldRecomputeRelated = true;
      }

      // Spam screen when active
      let nextStatus: PostStatus = requestedStatus;
      if (requestedStatus === 'active') {
        const mergedTitle = updates.title ?? post.title;
        const mergedSummary = updates.summary ?? post.summary;
        const mergedNotes = updates.notes ?? post.notes;
        const mergedPrompt = updates.discussion_prompt ?? post.discussion_prompt;
        const mergedTags = updates.tags ?? post.tags ?? [];
        const mergedTaxTags = updates.taxonomy_tags ?? post.taxonomy_tags ?? [];
        const mergedTakeaways = updates.takeaways_json ?? post.takeaways_json ?? [];
        const mergedMa = updates.mains_analysis ?? post.mains_analysis;
        const mergedDc = updates.depth_context ?? post.depth_context;
        const flags = detectSpamFlags(
          mergedTitle,
          mergedSummary,
          mergedNotes,
          mergedPrompt,
          updates.source_url ?? post.source_url,
          ...mergedTags,
          ...mergedTaxTags,
          ...mergedTakeaways,
          mergedMa?.background,
          ...(mergedMa?.arguments_for || []),
          ...(mergedMa?.challenges || []),
          ...(mergedMa?.way_forward || []),
          ...(mergedMa?.static_links || []),
          ...(mergedDc?.explainer_paragraphs || []),
          ...(mergedDc?.prelims_facts || []),
          ...(mergedDc?.data_committees || [])
        );
        if (flags.length > 0 && !mod) {
          nextStatus = 'flagged';
          updates.spam_flags = flags;
        }
      }

      updates.status = nextStatus;
      updates.visibility = nextStatus === 'draft' ? 'private' : nextVisibility;
      if (updates.visibility === 'private' || nextStatus !== 'active') {
        updates.is_pinned = false;
      }

      const wasCounted = prevStatus === 'active' && prevVisibility === 'public';
      const nowCounted = nextStatus === 'active' && updates.visibility === 'public';

      // Verify pinned_resource_ids INSIDE the transaction (when supplied OR when becoming publicly counted)
      const needsPinVerify = Array.isArray(body?.pinned_resource_ids) || (!wasCounted && nowCounted);
      const rawCandidatePins: string[] = needsPinVerify
        ? Array.from(
            new Set(
              (Array.isArray(body?.pinned_resource_ids)
                ? body.pinned_resource_ids
                : Array.isArray(post.pinned_resource_ids)
                ? post.pinned_resource_ids
                : []
              )
                .map((x: unknown) => String(x || '').trim())
                .filter((x: string) => isValidFirestoreId(x) && x !== id)
            )
          ).slice(0, 5) as string[]
        : [];

      const pinSnaps = rawCandidatePins.length > 0
        ? await Promise.all(rawCandidatePins.map((pid) => tx.get(adminDb.collection('community_posts').doc(pid))))
        : [];

      // Support updating/clearing channel_id on draft edits (strictly gated on ownership + active Ultimate plan)
      let hasChannelUpdate = false;
      let nextChannelId: string | null = null;
      let nextChannelSlug: string | null = null;
      let nextChannelName: string | null = null;
      if (body?.channel_id !== undefined) {
        const rawCid = typeof body.channel_id === 'string' ? body.channel_id.trim() : '';
        if (!rawCid) {
          hasChannelUpdate = true;
          nextChannelId = null;
          nextChannelSlug = null;
          nextChannelName = null;
        } else if (!rawCid.includes('/')) {
          const targetChSnap = await tx.get(adminDb.collection('community_channels').doc(rawCid));
          if (!targetChSnap.exists || targetChSnap.data()?.status !== 'active') {
            throw Object.assign(new Error('Selected channel not found.'), { status: 404 });
          }
          if (targetChSnap.data()?.owner_id !== user.uid) {
            throw Object.assign(new Error('Only the channel owner can publish into this channel.'), { status: 403 });
          }
          const planCheck = await getOwnerActiveUltimateStatus(user.uid);
          if (!planCheck.is_ultimate) {
            throw Object.assign(
              new Error('Your Ultimate plan has expired. Renew to publish into your channel.'),
              { status: 403 }
            );
          }
          hasChannelUpdate = true;
          nextChannelId = targetChSnap.id;
          nextChannelSlug = String(targetChSnap.data()?.slug || '');
          nextChannelName = String(targetChSnap.data()?.name || '');
        }
      }

      const oldChannelId = post.channel_id || null;
      const effectiveChannelId = hasChannelUpdate ? nextChannelId : oldChannelId;

      const pRef = post.author_id && wasCounted !== nowCounted
        ? adminDb.collection('community_profiles').doc(post.author_id)
        : null;
      const oldChRef = oldChannelId && (wasCounted && (!nowCounted || effectiveChannelId !== oldChannelId))
        ? adminDb.collection('community_channels').doc(oldChannelId)
        : null;
      const newChRef = effectiveChannelId && (nowCounted && (!wasCounted || effectiveChannelId !== oldChannelId))
        ? adminDb.collection('community_channels').doc(effectiveChannelId)
        : null;
      const [pSnap, oldChSnap, newChSnap] = await Promise.all([
        pRef ? tx.get(pRef) : Promise.resolve(null),
        oldChRef ? tx.get(oldChRef) : Promise.resolve(null),
        newChRef ? tx.get(newChRef) : Promise.resolve(null),
      ]);

      // All reads done above; now apply writes
      if (hasChannelUpdate) {
        updates.channel_id = nextChannelId;
        updates.channel_slug = nextChannelSlug;
        updates.channel_name = nextChannelName;
      }
      if (needsPinVerify) {
        const verifiedPins = pinSnaps
          .filter((s: any) => s.exists && s.data()?.status === 'active' && s.data()?.visibility !== 'private')
          .map((s: any) => s.id);
        updates.pinned_resource_ids = verifiedPins;
      }

      tx.update(postRef, updates);

      if (pRef && pSnap?.exists) {
        const delta = nowCounted ? 1 : -1;
        tx.update(pRef, {
          post_count: Math.max(0, Number(pSnap.data()?.post_count || 0) + delta),
        });
      }
      if (oldChRef && oldChSnap?.exists) {
        tx.update(oldChRef, {
          post_count: Math.max(0, Number(oldChSnap.data()?.post_count || 0) - 1),
        });
      }
      if (newChRef && newChSnap?.exists) {
        tx.update(newChRef, {
          post_count: Math.max(0, Number(newChSnap.data()?.post_count || 0) + 1),
        });
      }

      if (wasCounted !== nowCounted) shouldRecomputeRelated = true;
      prevPinnedForDelta = wasCounted && Array.isArray(post.pinned_resource_ids) ? post.pinned_resource_ids : [];
      nextPinnedForDelta =
        nowCounted && Array.isArray(updates.pinned_resource_ids ?? post.pinned_resource_ids)
          ? ((updates.pinned_resource_ids ?? post.pinned_resource_ids) as string[])
          : [];
      finalVisibility = updates.visibility;
      finalStatus = nextStatus;
    });

    const prevSet = new Set(prevPinnedForDelta);
    const nextSet = new Set(nextPinnedForDelta);
    const pinsChanged =
      prevSet.size !== nextSet.size || [...prevSet].some((pid) => !nextSet.has(pid));

    // Ensure published public posts always have 20-25 auto-generated matching tags before matching (only when content/tags/visibility changed)
    if (shouldRecomputeRelated && finalStatus === 'active' && finalVisibility === 'public') {
      const freshSnap = await postRef.get();
      if (freshSnap.exists) {
        const fresh = freshSnap.data() as CommunityPost;
        const curTax = Array.isArray(fresh.taxonomy_tags) ? fresh.taxonomy_tags : [];
        if (curTax.length < 20) {
          const generated = await autoGenerateTaxonomyTags({
            title: fresh.title,
            summary: fresh.summary,
            gs_tag: fresh.gs_tag,
            takeaways: fresh.takeaways_json,
            tags: fresh.tags,
            existing_taxonomy_tags: curTax,
            notes: fresh.notes,
            mains_analysis: fresh.mains_analysis,
            depth_context: fresh.depth_context,
          });
          if (generated.length > curTax.length) {
            await postRef.update({ taxonomy_tags: generated });
            shouldRecomputeRelated = true;
          }
        }
      }
    }

    await Promise.all([
      coverUrlToDeleteAfterReplace
        ? deleteStorageCoverByUrl(coverUrlToDeleteAfterReplace)
        : Promise.resolve(),
      shouldRecomputeRelated
        ? recomputeRelatedForPost(id).catch((e) =>
            console.error('[community/posts PATCH] related match error:', e?.message || e)
          )
        : Promise.resolve(),
      pinsChanged
        ? updateCitedByCounts(prevPinnedForDelta, nextPinnedForDelta)
        : Promise.resolve(),
    ]);

    return NextResponse.json({
      success: true,
      visibility: finalVisibility,
      status: finalStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to update post visibility.' },
      { status: err?.status || 500 }
    );
  }
}
