import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import {
  deleteStorageCoverByUrl,
  isModerator,
  requireCommunityUser,
} from '@/lib/community/server-auth';
import { recomputeRelatedForPost, updateCitedByCounts } from '@/lib/community/matching';
import { getPresetCoverForTag, isValidFirestoreId, type CommunityPost, type CommunityReport } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    if (!isModerator(user)) {
      return NextResponse.json({ error: 'Moderator access required.' }, { status: 403 });
    }

    const [reportsSnap, flaggedPostsSnap, flaggedCommentsSnap, mutedSnap, activePostsSnap] =
      await Promise.all([
        adminDb.collection('community_reports').limit(100).get(),
        adminDb.collection('community_posts').where('status', '==', 'flagged').limit(100).get(),
        adminDb.collection('community_comments').where('status', '==', 'flagged').limit(100).get(),
        adminDb.collection('community_profiles').where('is_muted', '==', true).limit(100).get(),
        adminDb.collection('community_posts').where('status', '==', 'active').limit(100).get(),
      ]);

    const rawReports = (reportsSnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    })) as CommunityReport[]).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

    const enrichedReports: CommunityReport[] = await Promise.all(
      rawReports.slice(0, 60).map(async (r) => {
        try {
          const col = r.entity_type === 'post' ? 'community_posts' : 'community_comments';
          const snap = await adminDb.collection(col).doc(r.entity_id).get();
          if (!snap.exists) return { ...r, target_preview: null };
          const d = snap.data();
          return {
            ...r,
            target_preview: {
              title: d?.title,
              body: d?.body || d?.summary,
              author_id: d?.author_id,
              author_handle: d?.author_handle,
              status: d?.status,
              is_pinned: d?.is_pinned,
            },
          };
        } catch {
          return { ...r, target_preview: null };
        }
      })
    );

    const flaggedPosts = flaggedPostsSnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    })) as CommunityPost[];

    const flaggedComments = flaggedCommentsSnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    }));

    // Always include user_id: d.id AFTER spread so docs with null/missing user_id never crash Muted tab
    const mutedProfiles = mutedSnap.docs.map((d: any) => {
      const data = d.data() || {};
      return {
        ...data,
        user_id: d.id,
        handle: data.handle || `user_${String(d.id).slice(0, 6)}`,
        target_year: Number(data.target_year || 0),
      };
    });

    const allPosts = (activePostsSnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    })) as CommunityPost[])
      .filter((p) => p.visibility !== 'private')
      .sort((a, b) => {
        if (a.cover_type !== b.cover_type) {
          return a.cover_type === 'user_upload' ? -1 : 1;
        }
        return (b.created_at_ms || 0) - (a.created_at_ms || 0);
      });

    return NextResponse.json({
      success: true,
      reports: enrichedReports,
      flagged_posts: flaggedPosts,
      flagged_comments: flaggedComments,
      muted_profiles: mutedProfiles,
      all_posts: allPosts,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load moderation queue.' },
      { status: err?.status || 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    if (!isModerator(user)) {
      return NextResponse.json({ error: 'Moderator access required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();
    const targetId = String(body?.target_id || '').trim();
    const reportId = typeof body?.report_id === 'string' && isValidFirestoreId(body.report_id.trim())
      ? body.report_id.trim()
      : '';
    const now = new Date().toISOString();

    if (!action || !isValidFirestoreId(targetId)) {
      return NextResponse.json(
        { error: 'Valid action and target_id are required.' },
        { status: 400 }
      );
    }

    const resolveReportIfPresent = async () => {
      if (!reportId) return;
      const rRef = adminDb.collection('community_reports').doc(reportId);
      const rSnap = await rRef.get();
      if (rSnap.exists) {
        await rRef.update({ status: 'resolved', resolved_at: now, resolved_by: user.uid });
      }
    };

    switch (action) {
      case 'remove_post': {
        const pRef = adminDb.collection('community_posts').doc(targetId);
        let coverUrlToDelete: string | null = null;
        let prevPinnedIds: string[] = [];
        await adminDb.runTransaction(async (tx: any) => {
          const pSnap = await tx.get(pRef);
          if (!pSnap.exists) {
            throw Object.assign(new Error('Post not found.'), { status: 404 });
          }
          const post = pSnap.data() as CommunityPost;
          if (post.status === 'draft') {
            throw Object.assign(new Error('Post not found.'), { status: 404 });
          }
          const wasPublicActive = post.status === 'active' && post.visibility !== 'private';
          if (wasPublicActive && Array.isArray(post.pinned_resource_ids)) {
            prevPinnedIds = post.pinned_resource_ids;
          }
          const profRef = wasPublicActive && post.author_id
            ? adminDb.collection('community_profiles').doc(post.author_id)
            : null;
          const chRef = wasPublicActive && post.channel_id
            ? adminDb.collection('community_channels').doc(post.channel_id)
            : null;
          const [profSnap, chSnap] = await Promise.all([
            profRef ? tx.get(profRef) : Promise.resolve(null),
            chRef ? tx.get(chRef) : Promise.resolve(null),
          ]);

          tx.update(pRef, { status: 'removed', is_pinned: false });
          if (profRef && profSnap?.exists) {
            tx.update(profRef, {
              post_count: Math.max(0, Number(profSnap.data()?.post_count || 0) - 1),
            });
          }
          if (chRef && chSnap?.exists) {
            tx.update(chRef, {
              post_count: Math.max(0, Number(chSnap.data()?.post_count || 0) - 1),
            });
          }
          if (post.cover_type === 'user_upload' && post.cover_image_url) {
            coverUrlToDelete = post.cover_image_url;
          }
        });
        await Promise.all([
          coverUrlToDelete ? deleteStorageCoverByUrl(coverUrlToDelete) : Promise.resolve(),
          prevPinnedIds.length > 0 ? updateCitedByCounts(prevPinnedIds, []) : Promise.resolve(),
          recomputeRelatedForPost(targetId).catch((e) =>
            console.error('[community/moderation remove_post] related cleanup:', e?.message || e)
          ),
        ]);
        await resolveReportIfPresent();
        break;
      }
      case 'restore_post': {
        const pRef = adminDb.collection('community_posts').doc(targetId);
        let shouldSyncRestored = false;
        let restoredPinnedIds: string[] = [];
        await adminDb.runTransaction(async (tx: any) => {
          const pSnap = await tx.get(pRef);
          if (!pSnap.exists) {
            throw Object.assign(new Error('Post not found.'), { status: 404 });
          }
          const post = pSnap.data() as CommunityPost;
          if (post.status === 'draft') {
            throw Object.assign(new Error('Post not found.'), { status: 404 });
          }
          const wasPublicActive = post.status === 'active' && post.visibility !== 'private';
          const isNowPublic = post.visibility !== 'private';
          const profRef = !wasPublicActive && isNowPublic && post.author_id
            ? adminDb.collection('community_profiles').doc(post.author_id)
            : null;
          const chRef = !wasPublicActive && isNowPublic && post.channel_id
            ? adminDb.collection('community_channels').doc(post.channel_id)
            : null;
          const [profSnap, chSnap] = await Promise.all([
            profRef ? tx.get(profRef) : Promise.resolve(null),
            chRef ? tx.get(chRef) : Promise.resolve(null),
          ]);

          tx.update(pRef, { status: 'active' });
          if (profRef && profSnap?.exists) {
            tx.update(profRef, {
              post_count: Number(profSnap.data()?.post_count || 0) + 1,
            });
          }
          if (chRef && chSnap?.exists) {
            tx.update(chRef, {
              post_count: Number(chSnap.data()?.post_count || 0) + 1,
            });
          }
          if (!wasPublicActive && isNowPublic) {
            shouldSyncRestored = true;
            restoredPinnedIds = Array.isArray(post.pinned_resource_ids) ? post.pinned_resource_ids : [];
          }
        });
        if (shouldSyncRestored) {
          await Promise.all([
            restoredPinnedIds.length > 0 ? updateCitedByCounts([], restoredPinnedIds) : Promise.resolve(),
            recomputeRelatedForPost(targetId).catch((e) =>
              console.error('[community/moderation restore_post] related recompute:', e?.message || e)
            ),
          ]);
        }
        break;
      }
      case 'remove_comment': {
        const cRef = adminDb.collection('community_comments').doc(targetId);
        await adminDb.runTransaction(async (tx: any) => {
          const cSnap = await tx.get(cRef);
          if (!cSnap.exists) {
            throw Object.assign(new Error('Comment not found.'), { status: 404 });
          }
          const data = cSnap.data();
          const wasActive = data?.status === 'active';
          const pRef = wasActive && data?.post_id
            ? adminDb.collection('community_posts').doc(data.post_id)
            : null;
          const pSnap = pRef ? await tx.get(pRef) : null;

          tx.update(cRef, { status: 'removed' });
          if (pRef && pSnap?.exists) {
            tx.update(pRef, {
              comment_count: Math.max(0, Number(pSnap.data()?.comment_count || 0) - 1),
            });
          }
        });
        await resolveReportIfPresent();
        break;
      }
      case 'restore_comment': {
        const cRef = adminDb.collection('community_comments').doc(targetId);
        await adminDb.runTransaction(async (tx: any) => {
          const cSnap = await tx.get(cRef);
          if (!cSnap.exists) {
            throw Object.assign(new Error('Comment not found.'), { status: 404 });
          }
          const data = cSnap.data();
          const wasActive = data?.status === 'active';
          const pRef = !wasActive && data?.post_id
            ? adminDb.collection('community_posts').doc(data.post_id)
            : null;
          const pSnap = pRef ? await tx.get(pRef) : null;

          tx.update(cRef, { status: 'active' });
          if (pRef && pSnap?.exists) {
            tx.update(pRef, {
              comment_count: Number(pSnap.data()?.comment_count || 0) + 1,
            });
          }
        });
        break;
      }
      case 'strip_cover': {
        const pRef = adminDb.collection('community_posts').doc(targetId);
        const pSnap = await pRef.get();
        if (!pSnap.exists) {
          return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
        }
        const post = pSnap.data() as CommunityPost;
        if (post.status === 'draft') {
          return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
        }
        const oldUrl = post.cover_type === 'user_upload' ? post.cover_image_url : null;
        await pRef.update({
          cover_image_url: getPresetCoverForTag(post.gs_tag || 'GS2'),
          cover_type: 'preset',
        });
        if (oldUrl) await deleteStorageCoverByUrl(oldUrl);
        await resolveReportIfPresent();
        break;
      }
      case 'pin_post':
      case 'unpin_post': {
        const pRef = adminDb.collection('community_posts').doc(targetId);
        const pSnap = await pRef.get();
        if (!pSnap.exists) {
          return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
        }
        if (action === 'pin_post' && (pSnap.data()?.status !== 'active' || pSnap.data()?.visibility === 'private')) {
          return NextResponse.json({ error: 'Only public active posts can be pinned.' }, { status: 400 });
        }
        await pRef.update({ is_pinned: action === 'pin_post' });
        break;
      }
      case 'dismiss_report':
      case 'resolve_report': {
        const rRef = adminDb.collection('community_reports').doc(targetId);
        const rSnap = await rRef.get();
        if (!rSnap.exists) {
          return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
        }
        await rRef.update({
          status: action === 'dismiss_report' ? 'dismissed' : 'resolved',
          resolved_at: now,
          resolved_by: user.uid,
        });
        break;
      }
      case 'mute_user': {
        if (targetId === user.uid) {
          return NextResponse.json({ error: 'You cannot mute yourself.' }, { status: 400 });
        }
        await adminDb
          .collection('community_profiles')
          .doc(targetId)
          .set({ user_id: targetId, is_muted: true, updated_at: now }, { merge: true });
        break;
      }
      case 'unmute_user': {
        if (targetId === user.uid) {
          return NextResponse.json({ error: 'You cannot unmute yourself.' }, { status: 400 });
        }
        await adminDb
          .collection('community_profiles')
          .doc(targetId)
          .set({ user_id: targetId, is_muted: false, updated_at: now }, { merge: true });
        break;
      }
      default:
        return NextResponse.json({ error: `Unknown moderation action: ${action}` }, { status: 400 });
    }

    return NextResponse.json({ success: true, action, target_id: targetId });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to apply moderation action.' },
      { status: err?.status || 500 }
    );
  }
}
