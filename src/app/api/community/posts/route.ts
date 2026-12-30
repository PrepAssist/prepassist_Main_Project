import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import {
  getOptionalCommunityUser,
  isModerator,
  isOwnedStorageCoverUrl,
  requireCommunityUser,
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
  getPresetCoverForTag,
  isValidFirestoreId,
  parseHashtags,
  safeExternalUrl,
  type CommunityPost,
  type CoverType,
  type DepthContext,
  type GsTag,
  type MainsAnalysis,
  type PostStatus,
  type PostVisibility,
} from '@/lib/community/types';

export const dynamic = 'force-dynamic';

const PRESET_URL_SET = new Set(PRESET_COVERS.map((c) => c.url));
const MAX_SCAN_LIMIT = 300;

function compareIdsUtf16Desc(a: string, b: string): number {
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

function sortPostsForTab(posts: CommunityPost[], tab: 'latest' | 'top'): CommunityPost[] {
  return [...posts].sort((a, b) => {
    if (tab === 'top') {
      if ((b.upvote_count || 0) !== (a.upvote_count || 0)) {
        return (b.upvote_count || 0) - (a.upvote_count || 0);
      }
    }
    if ((b.created_at_ms || 0) !== (a.created_at_ms || 0)) {
      return (b.created_at_ms || 0) - (a.created_at_ms || 0);
    }
    return compareIdsUtf16Desc(a.id, b.id);
  });
}

function isAfterCursor(
  post: CommunityPost,
  tab: 'latest' | 'top',
  cursorCreatedAtMs: number,
  cursorId: string,
  cursorUpvotes: number | null
): boolean {
  if (tab === 'top' && cursorUpvotes !== null) {
    const up = post.upvote_count || 0;
    if (up < cursorUpvotes) return true;
    if (up > cursorUpvotes) return false;
  }
  const ms = post.created_at_ms || 0;
  if (ms < cursorCreatedAtMs) return true;
  if (ms === cursorCreatedAtMs && post.id < cursorId) return true;
  return false;
}

export async function GET(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }

    const viewer = await getOptionalCommunityUser(req);
    const mod = isModerator(viewer);
    const { searchParams } = req.nextUrl;

    const rawTab = searchParams.get('tab') || 'latest';
    const tab: 'latest' | 'top' | 'following' | 'bookmarks' | 'drafts' | 'private' =
      rawTab === 'top' ||
      rawTab === 'following' ||
      rawTab === 'bookmarks' ||
      rawTab === 'drafts' ||
      rawTab === 'private'
        ? rawTab
        : 'latest';
    const searchQuery = (searchParams.get('q') || '').trim().toLowerCase();
    const tagFilter = (searchParams.get('tag') || '').trim().toLowerCase().replace(/^#+/, '');
    const gsTagParam = (searchParams.get('gs_tag') || 'All').trim();
    const filterByTag = gsTagParam !== 'All' && GS_TAGS.includes(gsTagParam as GsTag);
    const limitParam = Number(searchParams.get('limit') || 12);
    const pageSize = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 30) : 12;

    const cursorCreatedAtParam = searchParams.get('cursorCreatedAt');
    const cursorId = (searchParams.get('cursorId') || '').trim();
    const cursorUpvotesParam = searchParams.get('cursorUpvotes');

    const parsedCursorMs = cursorCreatedAtParam !== null ? Number(cursorCreatedAtParam) : NaN;
    const parsedCursorUpvotes =
      cursorUpvotesParam !== null && cursorUpvotesParam !== ''
        ? Number(cursorUpvotesParam)
        : NaN;

    const hasCursor =
      Boolean(cursorId) &&
      Number.isFinite(parsedCursorMs) &&
      parsedCursorMs > 0;
    const cursorCreatedAtMs = hasCursor ? parsedCursorMs : 0;
    const cursorUpvotes =
      hasCursor && Number.isFinite(parsedCursorUpvotes) ? parsedCursorUpvotes : null;

    if (tab === 'drafts') {
      if (!viewer) {
        return NextResponse.json({
          success: true,
          posts: [],
          nextCursor: null,
          is_moderator: false,
          requires_auth: true,
        });
      }
      let snap;
      try {
        snap = await adminDb
          .collection('community_posts')
          .where('author_id', '==', viewer.uid)
          .where('status', '==', 'draft')
          .orderBy('updated_at_ms', 'desc')
          .limit(50)
          .get();
      } catch {
        snap = await adminDb
          .collection('community_posts')
          .where('author_id', '==', viewer.uid)
          .where('status', '==', 'draft')
          .limit(50)
          .get();
      }
      const drafts = (snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as CommunityPost[]).sort(
        (a, b) => (b.updated_at_ms || b.created_at_ms || 0) - (a.updated_at_ms || a.created_at_ms || 0)
      );
      return NextResponse.json({
        success: true,
        posts: drafts.map((d) => sanitizePostForViewer(d, mod)),
        nextCursor: null,
        is_moderator: mod,
      });
    }

    if (tab === 'private') {
      if (!viewer) {
        return NextResponse.json({
          success: true,
          posts: [],
          nextCursor: null,
          is_moderator: false,
          requires_auth: true,
        });
      }
      const snap = await adminDb
        .collection('community_posts')
        .where('author_id', '==', viewer.uid)
        .where('status', '==', 'active')
        .limit(100)
        .get();
      const privatePosts = (snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as CommunityPost[])
        .filter((p) => p.visibility === 'private')
        .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0));
      return NextResponse.json({
        success: true,
        posts: privatePosts.map((p) => sanitizePostForViewer(p, mod)),
        nextCursor: null,
        is_moderator: mod,
      });
    }

    const sortMode: 'latest' | 'top' = tab === 'top' ? 'top' : 'latest';
    let fetchedPosts: CommunityPost[] = [];
    let rawHasMore: boolean | null = null;
    let rawLastDocPost: CommunityPost | null = null;
    const needsCustomFilter =
      tab === 'following' ||
      tab === 'bookmarks' ||
      Boolean(searchQuery) ||
      Boolean(tagFilter);

    if (needsCustomFilter) {
      if ((tab === 'following' || tab === 'bookmarks') && !viewer) {
        return NextResponse.json({
          success: true,
          posts: [],
          nextCursor: null,
          is_moderator: false,
          requires_auth: true,
        });
      }

      const [postsSnap, followsSnap, bookmarksSnap] = await Promise.all([
        adminDb
          .collection('community_posts')
          .where('status', '==', 'active')
          .limit(MAX_SCAN_LIMIT)
          .get(),
        tab === 'following' && viewer
          ? adminDb.collection('community_follows').where('follower_id', '==', viewer.uid).limit(500).get()
          : Promise.resolve(null),
        tab === 'bookmarks' && viewer
          ? adminDb.collection('community_bookmarks').where('user_id', '==', viewer.uid).limit(500).get()
          : Promise.resolve(null),
      ]);

      let allActive = (postsSnap.docs.map((doc: any) => ({
        id: doc.id,
        ...doc.data(),
      })) as CommunityPost[]).filter((p) => p.visibility !== 'private');

      if (tab === 'following' && followsSnap) {
        const followingIds = new Set(followsSnap.docs.map((d: any) => d.data().following_id));
        allActive = allActive.filter((p) => followingIds.has(p.author_id));
      }
      if (tab === 'bookmarks' && bookmarksSnap) {
        const bookmarkedIds = new Set(bookmarksSnap.docs.map((d: any) => d.data().post_id));
        allActive = allActive.filter((p) => bookmarkedIds.has(p.id));
      }
      if (filterByTag) {
        allActive = allActive.filter((p) => p.gs_tag === gsTagParam);
      }
      if (tagFilter) {
        allActive = allActive.filter(
          (p) => Array.isArray(p.tags) && p.tags.some((t) => t.toLowerCase() === tagFilter)
        );
      }
      if (searchQuery) {
        const cleanQ = searchQuery.replace(/^#+/, '');
        allActive = allActive.filter(
          (p) =>
            (p.title || '').toLowerCase().includes(searchQuery) ||
            (p.summary || '').toLowerCase().includes(searchQuery) ||
            (p.author_handle || '').toLowerCase().includes(searchQuery) ||
            (p.gs_tag || '').toLowerCase().includes(searchQuery) ||
            (Array.isArray(p.tags) && p.tags.some((t) => t.toLowerCase().includes(cleanQ)))
        );
      }

      allActive = sortPostsForTab(allActive, sortMode);
      if (hasCursor) {
        allActive = allActive.filter((p) =>
          isAfterCursor(p, sortMode, cursorCreatedAtMs, cursorId, cursorUpvotes)
        );
      }
      fetchedPosts = allActive.slice(0, pageSize + 1);
    } else {
      try {
        let queryRef: FirebaseFirestore.Query = adminDb
          .collection('community_posts')
          .where('status', '==', 'active');

        if (filterByTag) {
          queryRef = queryRef.where('gs_tag', '==', gsTagParam);
        }

        if (sortMode === 'top') {
          queryRef = queryRef
            .orderBy('upvote_count', 'desc')
            .orderBy('created_at_ms', 'desc')
            .orderBy('__name__', 'desc');
          if (hasCursor && cursorUpvotes !== null) {
            queryRef = queryRef.startAfter(cursorUpvotes, cursorCreatedAtMs, cursorId);
          }
        } else {
          queryRef = queryRef
            .orderBy('created_at_ms', 'desc')
            .orderBy('__name__', 'desc');
          if (hasCursor) {
            queryRef = queryRef.startAfter(cursorCreatedAtMs, cursorId);
          }
        }

        const snap = await queryRef.limit(pageSize + 1).get();
        const rawDocs = snap.docs.map((doc: any) => ({
          id: doc.id,
          ...doc.data(),
        })) as CommunityPost[];
        rawHasMore = rawDocs.length > pageSize;
        const rawPage = rawHasMore ? rawDocs.slice(0, pageSize) : rawDocs;
        rawLastDocPost = rawPage.length > 0 ? rawPage[rawPage.length - 1] : null;
        fetchedPosts = rawPage.filter((p) => p.visibility !== 'private');
      } catch (indexErr: any) {
        console.warn('[community/posts] Falling back to bounded cursor query:', indexErr?.message);
        const snap = await adminDb
          .collection('community_posts')
          .where('status', '==', 'active')
          .limit(MAX_SCAN_LIMIT)
          .get();

        let allActive = (snap.docs.map((doc: any) => ({
          id: doc.id,
          ...doc.data(),
        })) as CommunityPost[]).filter((p) => p.visibility !== 'private');

        if (filterByTag) {
          allActive = allActive.filter((p) => p.gs_tag === gsTagParam);
        }

        allActive = sortPostsForTab(allActive, sortMode);
        if (hasCursor) {
          allActive = allActive.filter((p) =>
            isAfterCursor(p, sortMode, cursorCreatedAtMs, cursorId, cursorUpvotes)
          );
        }
        fetchedPosts = allActive.slice(0, pageSize + 1);
      }
    }

    const hasMore = rawHasMore !== null ? rawHasMore : fetchedPosts.length > pageSize;
    const pagePosts =
      rawHasMore !== null
        ? fetchedPosts
        : hasMore
        ? fetchedPosts.slice(0, pageSize)
        : fetchedPosts;

    // Fetch pinned posts separately on Page 1; exclude pinned posts on Page 2+ so they never duplicate
    let orderedPosts = hasCursor && !needsCustomFilter
      ? pagePosts.filter((p) => !p.is_pinned)
      : pagePosts;
    if (!hasCursor && !needsCustomFilter) {
      try {
        let pinnedQuery: FirebaseFirestore.Query = adminDb
          .collection('community_posts')
          .where('status', '==', 'active')
          .where('is_pinned', '==', true);
        if (filterByTag) {
          pinnedQuery = pinnedQuery.where('gs_tag', '==', gsTagParam);
        }
        const pinnedSnap = await pinnedQuery.limit(10).get();
        const pinnedPosts = sortPostsForTab(
          (pinnedSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as CommunityPost[]).filter(
            (p) => p.visibility !== 'private'
          ),
          sortMode
        );
        const pinnedIds = new Set(pinnedPosts.map((p) => p.id));
        orderedPosts = [...pinnedPosts, ...pagePosts.filter((p) => !pinnedIds.has(p.id))];
      } catch {
        const pinned = pagePosts.filter((p) => p.is_pinned);
        const rest = pagePosts.filter((p) => !p.is_pinned);
        orderedPosts = [...pinned, ...rest];
      }
    }

    // Annotate viewer states safely (chunked/bounded)
    if (viewer && orderedPosts.length > 0) {
      const uniqueAuthors = Array.from(new Set(orderedPosts.map((p) => p.author_id)));
      const n = orderedPosts.length;
      const refs = [
        ...orderedPosts.map((p) =>
          adminDb.collection('community_upvotes').doc(`${viewer.uid}_post_${p.id}`)
        ),
        ...orderedPosts.map((p) =>
          adminDb.collection('community_bookmarks').doc(`${viewer.uid}_${p.id}`)
        ),
        ...orderedPosts.map((p) =>
          adminDb.collection('community_restacks').doc(`${viewer.uid}_${p.id}`)
        ),
        ...uniqueAuthors.map((aid) =>
          adminDb.collection('community_follows').doc(`${viewer.uid}_${aid}`)
        ),
      ];
      const snaps = await adminDb.getAll(...refs);
      const followingSet = new Set<string>();
      uniqueAuthors.forEach((aid, idx) => {
        if (snaps[3 * n + idx]?.exists) followingSet.add(aid);
      });

      orderedPosts = orderedPosts.map((p, idx) =>
        sanitizePostForViewer(
          {
            ...p,
            restack_count: Number(p.restack_count || 0),
            view_count: Number(p.view_count || 0),
            viewer_has_upvoted: snaps[idx]?.exists || false,
            viewer_has_bookmarked: snaps[n + idx]?.exists || false,
            viewer_has_restacked: snaps[2 * n + idx]?.exists || false,
            viewer_is_following_author: followingSet.has(p.author_id),
          },
          mod
        )
      );
    } else {
      orderedPosts = orderedPosts.map((p) =>
        sanitizePostForViewer(
          {
            ...p,
            restack_count: Number(p.restack_count || 0),
            view_count: Number(p.view_count || 0),
          },
          mod
        )
      );
    }

    const lastPost = rawLastDocPost || pagePosts[pagePosts.length - 1];
    const nextCursor =
      hasMore && lastPost
        ? {
            createdAtMs: lastPost.created_at_ms,
            id: lastPost.id,
            upvotes: sortMode === 'top' ? lastPost.upvote_count || 0 : undefined,
          }
        : null;

    return NextResponse.json({
      success: true,
      posts: orderedPosts,
      nextCursor,
      is_moderator: mod,
    });
  } catch (err: any) {
    console.error('[community/posts GET] Error:', err?.message || err);
    return NextResponse.json(
      { error: 'Failed to load community feed.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from publishing posts.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const title = String(body?.title || '').trim();
    const summary = String(body?.summary || '').trim();
    const discussionPrompt = String(body?.discussion_prompt || '').trim().slice(0, 1000);
    const notes = String(body?.notes || '').trim().slice(0, 3000);
    const gsTag: GsTag = GS_TAGS.includes(body?.gs_tag) ? body.gs_tag : 'GS2';
    const visibility: PostVisibility = body?.visibility === 'private' ? 'private' : 'public';
    const saveAsDraft = body?.status === 'draft';
    const tags = parseHashtags(body?.tags);
    let taxonomyTags = sanitizeTaxonomyTags(body?.taxonomy_tags, tags, 25);
    const sourceUrl = safeExternalUrl(body?.source_url);

    const rawTakeaways = Array.isArray(body?.takeaways) ? body.takeaways : [];
    const takeaways = rawTakeaways
      .map((t: unknown) => String(t || '').trim().slice(0, 400))
      .filter(Boolean)
      .slice(0, 5);

    if (!saveAsDraft) {
      if (title.length < 6 || title.length > 200) {
        return NextResponse.json(
          { error: 'Headline must be between 6 and 200 characters.' },
          { status: 400 }
        );
      }
      if (summary.length < 20 || summary.length > 1500) {
        return NextResponse.json(
          { error: 'Summary must be between 20 and 1500 characters.' },
          { status: 400 }
        );
      }
      if (takeaways.length === 0) {
        return NextResponse.json(
          { error: 'Please include at least 1 key takeaway bullet.' },
          { status: 400 }
        );
      }
    } else if (title.length < 1 && summary.length < 1) {
      return NextResponse.json(
        { error: 'Add a headline or summary before saving a draft.' },
        { status: 400 }
      );
    }

    const rightsConfirmed = Boolean(body?.rights_confirmed);
    const requestedCoverType: CoverType =
      body?.cover_type === 'user_upload' ? 'user_upload' : 'preset';
    const requestedCoverUrl = String(body?.cover_image_url || '').trim();

    if (requestedCoverType === 'user_upload' && !rightsConfirmed) {
      return NextResponse.json(
        { error: 'You must confirm rights to upload a custom cover image.' },
        { status: 400 }
      );
    }

    let finalCoverUrl = getPresetCoverForTag(gsTag);
    let finalCoverType: CoverType = 'preset';

    if (requestedCoverType === 'user_upload') {
      if (!isOwnedStorageCoverUrl(requestedCoverUrl, user.uid)) {
        return NextResponse.json(
          { error: 'Custom cover image must be uploaded through the Community cover uploader.' },
          { status: 400 }
        );
      }
      finalCoverUrl = requestedCoverUrl;
      finalCoverType = 'user_upload';
    } else if (PRESET_URL_SET.has(requestedCoverUrl)) {
      finalCoverUrl = requestedCoverUrl;
      finalCoverType = 'preset';
    }

    // Parse and cap Mains analysis BEFORE spam scanning
    const rawMa = body?.mains_analysis;
    let mainsAnalysis: MainsAnalysis | null = null;
    if (rawMa && typeof rawMa === 'object') {
      const cleanedMa: MainsAnalysis = {
        background: String(rawMa.background || '').trim().slice(0, 1200),
        arguments_for: Array.isArray(rawMa.arguments_for)
          ? rawMa.arguments_for.map((s: unknown) => String(s || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
          : [],
        challenges: Array.isArray(rawMa.challenges)
          ? rawMa.challenges.map((s: unknown) => String(s || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
          : [],
        way_forward: Array.isArray(rawMa.way_forward)
          ? rawMa.way_forward.map((s: unknown) => String(s || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
          : [],
        static_links: Array.isArray(rawMa.static_links)
          ? rawMa.static_links.map((s: unknown) => String(s || '').trim().slice(0, 120)).filter(Boolean).slice(0, 8)
          : [],
      };
      if (
        cleanedMa.background ||
        cleanedMa.arguments_for.length ||
        cleanedMa.challenges.length ||
        cleanedMa.way_forward.length ||
        cleanedMa.static_links.length
      ) {
        mainsAnalysis = cleanedMa;
      }
    }

    // Parse and cap Depth Context Pack
    const rawDc = body?.depth_context;
    let depthContext: DepthContext | null = null;
    if (rawDc && typeof rawDc === 'object') {
      const cleanedDc: DepthContext = {
        explainer_paragraphs: Array.isArray(rawDc.explainer_paragraphs)
          ? rawDc.explainer_paragraphs.map((s: unknown) => String(s || '').trim().slice(0, 1200)).filter(Boolean).slice(0, 6)
          : [],
        prelims_facts: Array.isArray(rawDc.prelims_facts)
          ? rawDc.prelims_facts.map((s: unknown) => String(s || '').trim().slice(0, 350)).filter(Boolean).slice(0, 6)
          : [],
        data_committees: Array.isArray(rawDc.data_committees)
          ? rawDc.data_committees.map((s: unknown) => String(s || '').trim().slice(0, 300)).filter(Boolean).slice(0, 6)
          : [],
      };
      if (
        cleanedDc.explainer_paragraphs.length ||
        cleanedDc.prelims_facts.length ||
        cleanedDc.data_committees.length
      ) {
        depthContext = cleanedDc;
      }
    }

    // Validate pinned_resource_ids (max 5 unique active PUBLIC posts)
    const rawPinnedIds = Array.isArray(body?.pinned_resource_ids) ? body.pinned_resource_ids : [];
    const candidatePinnedIds = Array.from(
      new Set(
        rawPinnedIds
          .map((x: unknown) => String(x || '').trim())
          .filter((x: string) => isValidFirestoreId(x))
      )
    ).slice(0, 5) as string[];

    let verifiedPinnedIds: string[] = [];
    if (candidatePinnedIds.length > 0) {
      const refs = candidatePinnedIds.map((pid) => adminDb.collection('community_posts').doc(pid));
      const snaps = await adminDb.getAll(...refs);
      verifiedPinnedIds = snaps
        .filter((s: any) => s.exists && s.data()?.status === 'active' && s.data()?.visibility !== 'private')
        .map((s: any) => s.id);
    }

    const dismissedRelatedIds = Array.from(
      new Set(
        (Array.isArray(body?.dismissed_related_ids) ? body.dismissed_related_ids : [])
          .map((x: unknown) => String(x || '').trim())
          .filter((x: string) => isValidFirestoreId(x))
      )
    ).slice(0, 50) as string[];

    // Auto-generate 20-25 canonical matching tags on publish when missing (e.g. manual Write Blog/Note)
    if (!saveAsDraft && visibility === 'public' && taxonomyTags.length < 20) {
      taxonomyTags = await autoGenerateTaxonomyTags({
        title,
        summary,
        gs_tag: gsTag,
        takeaways,
        tags,
        existing_taxonomy_tags: taxonomyTags,
        notes,
        mains_analysis: mainsAnalysis,
        depth_context: depthContext,
      });
    }

    // Screen ALL user-supplied fields including mains_analysis & depth_context
    const spamFlags = saveAsDraft
      ? []
      : detectSpamFlags(
          title,
          summary,
          notes,
          discussionPrompt,
          sourceUrl,
          ...tags,
          ...taxonomyTags,
          ...takeaways,
          mainsAnalysis?.background,
          ...(mainsAnalysis?.arguments_for || []),
          ...(mainsAnalysis?.challenges || []),
          ...(mainsAnalysis?.way_forward || []),
          ...(mainsAnalysis?.static_links || []),
          ...(depthContext?.explainer_paragraphs || []),
          ...(depthContext?.prelims_facts || []),
          ...(depthContext?.data_committees || [])
        );
    const status: PostStatus = saveAsDraft
      ? 'draft'
      : spamFlags.length > 0
      ? 'flagged'
      : 'active';

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const postRef = adminDb.collection('community_posts').doc();
    const profileRef = adminDb.collection('community_profiles').doc(user.uid);

    // Optional channel publication assignment (STRICT Ultimate plan + ownership gate)
    let channelId: string | null = null;
    let channelSlug: string | null = null;
    let channelName: string | null = null;
    const rawChannelId = typeof body?.channel_id === 'string' ? body.channel_id.trim() : '';
    if (rawChannelId) {
      if (!isValidFirestoreId(rawChannelId)) {
        return NextResponse.json({ error: 'Invalid channel_id.' }, { status: 400 });
      }
      const cSnap = await adminDb.collection('community_channels').doc(rawChannelId).get();
      if (!cSnap.exists || cSnap.data()?.status !== 'active') {
        return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
      }
      if (cSnap.data()?.owner_id !== user.uid) {
        return NextResponse.json(
          { error: 'Only the channel owner can publish into this channel.' },
          { status: 403 }
        );
      }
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
      channelId = cSnap.id;
      channelSlug = String(cSnap.data()?.slug || '');
      channelName = String(cSnap.data()?.name || '');
    }

    const newPost: CommunityPost = {
      id: postRef.id,
      author_id: user.uid,
      author_handle: user.profile.handle,
      author_target_year: user.profile.target_year,
      title,
      summary,
      takeaways_json: takeaways,
      discussion_prompt: discussionPrompt,
      notes,
      mains_analysis: mainsAnalysis,
      depth_context: depthContext,
      gs_tag: gsTag,
      tags,
      taxonomy_tags: taxonomyTags,
      pinned_resource_ids: verifiedPinnedIds,
      dismissed_related_ids: dismissedRelatedIds,
      related_posts: [],
      cited_by_count: 0,
      channel_id: channelId,
      channel_slug: channelSlug,
      channel_name: channelName,
      source_url: sourceUrl,
      cover_image_url: finalCoverUrl,
      cover_type: finalCoverType,
      upvote_count: 0,
      comment_count: 0,
      restack_count: 0,
      view_count: 0,
      is_pinned: false,
      status,
      visibility: saveAsDraft ? 'private' : visibility,
      spam_flags: spamFlags,
      created_at: nowIso,
      created_at_ms: nowMs,
      updated_at: nowIso,
      updated_at_ms: nowMs,
    };

    await adminDb.runTransaction(async (tx: any) => {
      const pSnap = await tx.get(profileRef);
      const cRef = channelId && status === 'active' && visibility === 'public'
        ? adminDb.collection('community_channels').doc(channelId)
        : null;
      const cSnap = cRef ? await tx.get(cRef) : null;

      tx.set(postRef, newPost);
      if (status === 'active' && visibility === 'public') {
        const curPosts = Number(pSnap.data()?.post_count || 0);
        tx.set(profileRef, { post_count: curPosts + 1 }, { merge: true });
        if (cRef && cSnap?.exists) {
          tx.update(cRef, { post_count: Number(cSnap.data()?.post_count || 0) + 1 });
        }
      }
    });

    if (status === 'active' && visibility === 'public') {
      await Promise.all([
        recomputeRelatedForPost(postRef.id).catch((e) =>
          console.error('[community/posts POST] related match error:', e?.message || e)
        ),
        verifiedPinnedIds.length > 0
          ? updateCitedByCounts([], verifiedPinnedIds)
          : Promise.resolve(),
      ]);
    }

    return NextResponse.json(
      {
        success: true,
        post: {
          ...sanitizePostForViewer(newPost, isModerator(user)),
          viewer_has_upvoted: false,
        },
        flagged_for_review: status === 'flagged',
        message: saveAsDraft
          ? 'Draft saved privately.'
          : status === 'flagged'
          ? 'Your post contained an external promo/invite link and is held for moderator review.'
          : 'Post published to the Community Hub!',
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('[community/posts POST] Error:', err?.message || err);
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to publish post.' },
      { status: err?.status || 500 }
    );
  }
}
