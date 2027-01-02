import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { logCommunityAdminAction } from '@/lib/community/admin-audit';
import { deleteStorageCoverByUrl, requireCommunityUser } from '@/lib/community/server-auth';
import { recomputeRelatedForPost, updateCitedByCounts } from '@/lib/community/matching';
import { isValidFirestoreId, type CommunityPost, type CommunityReport } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

type ReportAction =
  | 'approve_post'
  | 'approve_comment'
  | 'remove_post'
  | 'remove_comment'
  | 'hard_delete_comment'
  | 'dismiss_report';

const VALID_ACTIONS = new Set<ReportAction>([
  'approve_post',
  'approve_comment',
  'remove_post',
  'remove_comment',
  'hard_delete_comment',
  'dismiss_report',
]);

async function deleteDocRefsInBatches(refs: any[]): Promise<number> {
  if (!adminDb || refs.length === 0) return 0;
  let deleted = 0;
  for (let i = 0; i < refs.length; i += 400) {
    const chunk = refs.slice(i, i + 400);
    const batch = adminDb.batch();
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

export async function GET(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const [reportsSnap, flaggedPostsSnap, flaggedCommentsSnap] = await Promise.all([
      adminDb.collection('community_reports').limit(150).get(),
      adminDb.collection('community_posts').where('status', '==', 'flagged').limit(100).get(),
      adminDb.collection('community_comments').where('status', '==', 'flagged').limit(100).get(),
    ]);

    const rawReports = (
      reportsSnap.docs.map((d: any) => ({
        id: d.id,
        ...d.data(),
      })) as CommunityReport[]
    ).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

    const openReportsCount = rawReports.filter((r) => r.status === 'open').length;

    const enrichedReports: CommunityReport[] = await Promise.all(
      rawReports.slice(0, 100).map(async (r) => {
        try {
          const col = r.entity_type === 'post' ? 'community_posts' : 'community_comments';
          const snap = await adminDb.collection(col).doc(r.entity_id).get();
          if (!snap.exists) return { ...r, target_preview: null };
          const d = snap.data() || {};
          return {
            ...r,
            target_preview: {
              title: d.title,
              body: d.body || d.summary,
              author_id: d.author_id,
              author_handle: d.author_handle,
              status: d.status,
              is_pinned: d.is_pinned,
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

    return NextResponse.json({
      success: true,
      counts: {
        open_reports: openReportsCount,
        total_reports: rawReports.length,
        flagged_posts: flaggedPosts.length,
        flagged_comments: flaggedComments.length,
      },
      reports: enrichedReports,
      flagged_posts: flaggedPosts,
      flagged_comments: flaggedComments,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load reports queue.' },
      { status: err?.status || 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim() as ReportAction;
    const targetId = typeof body?.target_id === 'string' ? body.target_id.trim() : '';
    const reportId = typeof body?.report_id === 'string' ? body.report_id.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const now = new Date().toISOString();

    if (!VALID_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Invalid report action.' }, { status: 400 });
    }

    const effectiveReportId = isValidFirestoreId(reportId) ? reportId : '';
    const effectiveTargetId = isValidFirestoreId(targetId) ? targetId : '';

    if (action === 'dismiss_report') {
      const idToDismiss = effectiveReportId || effectiveTargetId;
      if (!idToDismiss) {
        return NextResponse.json({ error: 'Valid report_id is required.' }, { status: 400 });
      }
      const rRef = adminDb.collection('community_reports').doc(idToDismiss);
      const rSnap = await rRef.get();
      if (!rSnap.exists) {
        return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
      }
      await rRef.update({
        status: 'dismissed',
        resolved_at: now,
        resolved_by: user.uid,
      });
      await logCommunityAdminAction({
        actor_uid: user.uid,
        actor_email: user.email,
        action: 'report_dismiss',
        target_type: 'report',
        target_id: idToDismiss,
        reason: reason || undefined,
      });
      return NextResponse.json({ success: true, action, report_id: idToDismiss });
    }

    if (!effectiveTargetId) {
      return NextResponse.json({ error: 'Valid target_id is required.' }, { status: 400 });
    }

    const resolveReportIfPresent = async () => {
      if (!effectiveReportId) return;
      const rRef = adminDb!.collection('community_reports').doc(effectiveReportId);
      const rSnap = await rRef.get();
      if (rSnap.exists) {
        await rRef.update({
          status: 'resolved',
          resolved_at: now,
          resolved_by: user.uid,
        });
      }
    };

    let targetType: 'post' | 'comment' = 'post';
    let targetLabel = effectiveTargetId;
    let details: Record<string, any> | undefined;

    switch (action) {
      case 'approve_post': {
        targetType = 'post';
        const pRef = adminDb.collection('community_posts').doc(effectiveTargetId);
        let shouldSync = false;
        let pinnedIds: string[] = [];
        await adminDb.runTransaction(async (tx: any) => {
          const pSnap = await tx.get(pRef);
          if (!pSnap.exists) {
            throw Object.assign(new Error('Post not found.'), { status: 404 });
          }
          const post = pSnap.data() as CommunityPost;
          targetLabel = String(post.title || effectiveTargetId);
          const wasPublicActive = post.status === 'active' && post.visibility !== 'private';
          const isNowPublic = post.visibility !== 'private';
          const profRef =
            !wasPublicActive && isNowPublic && post.author_id
              ? adminDb!.collection('community_profiles').doc(post.author_id)
              : null;
          const chRef =
            !wasPublicActive && isNowPublic && post.channel_id
              ? adminDb!.collection('community_channels').doc(post.channel_id)
              : null;
          const [profSnap, chSnap] = await Promise.all([
            profRef ? tx.get(profRef) : Promise.resolve(null),
            chRef ? tx.get(chRef) : Promise.resolve(null),
          ]);

          tx.update(pRef, { status: 'active' });
          if (profRef && profSnap?.exists) {
            tx.update(profRef, { post_count: Number(profSnap.data()?.post_count || 0) + 1 });
          }
          if (chRef && chSnap?.exists) {
            tx.update(chRef, { post_count: Number(chSnap.data()?.post_count || 0) + 1 });
          }
          if (!wasPublicActive && isNowPublic) {
            shouldSync = true;
            pinnedIds = Array.isArray(post.pinned_resource_ids) ? post.pinned_resource_ids : [];
          }
        });
        if (shouldSync) {
          await Promise.all([
            pinnedIds.length > 0 ? updateCitedByCounts([], pinnedIds) : Promise.resolve(),
            recomputeRelatedForPost(effectiveTargetId).catch((e) =>
              console.error('[admin/community/reports approve_post] related sync:', e?.message || e)
            ),
          ]);
        }
        await resolveReportIfPresent();
        break;
      }

      case 'remove_post': {
        targetType = 'post';
        const pRef = adminDb.collection('community_posts').doc(effectiveTargetId);
        let coverUrlToDelete: string | null = null;
        let prevPinnedIds: string[] = [];
        let wasPublicActive = false;
        await adminDb.runTransaction(async (tx: any) => {
          const pSnap = await tx.get(pRef);
          if (!pSnap.exists) {
            throw Object.assign(new Error('Post not found.'), { status: 404 });
          }
          const post = pSnap.data() as CommunityPost;
          targetLabel = String(post.title || effectiveTargetId);
          wasPublicActive = post.status === 'active' && post.visibility !== 'private';
          if (wasPublicActive && Array.isArray(post.pinned_resource_ids)) {
            prevPinnedIds = post.pinned_resource_ids;
          }
          const profRef =
            wasPublicActive && post.author_id
              ? adminDb!.collection('community_profiles').doc(post.author_id)
              : null;
          const chRef =
            wasPublicActive && post.channel_id
              ? adminDb!.collection('community_channels').doc(post.channel_id)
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
            const cUpdates: Record<string, any> = {
              post_count: Math.max(0, Number(chSnap.data()?.post_count || 0) - 1),
            };
            if (chSnap.data()?.pinned_post_id === effectiveTargetId) {
              cUpdates.pinned_post_id = null;
            }
            tx.update(chRef, cUpdates);
          }
          if (post.cover_type === 'user_upload' && post.cover_image_url) {
            coverUrlToDelete = post.cover_image_url;
          }
        });
        await Promise.all([
          coverUrlToDelete ? deleteStorageCoverByUrl(coverUrlToDelete) : Promise.resolve(),
          prevPinnedIds.length > 0 ? updateCitedByCounts(prevPinnedIds, []) : Promise.resolve(),
          wasPublicActive
            ? recomputeRelatedForPost(effectiveTargetId).catch((e) =>
                console.error('[admin/community/reports remove_post] related cleanup:', e?.message || e)
              )
            : Promise.resolve(),
        ]);
        await resolveReportIfPresent();
        break;
      }

      case 'approve_comment': {
        targetType = 'comment';
        const cRef = adminDb.collection('community_comments').doc(effectiveTargetId);
        await adminDb.runTransaction(async (tx: any) => {
          const cSnap = await tx.get(cRef);
          if (!cSnap.exists) {
            throw Object.assign(new Error('Comment not found.'), { status: 404 });
          }
          const data = cSnap.data() || {};
          targetLabel = String(data.body || effectiveTargetId).slice(0, 100);
          const wasActive = data.status === 'active';
          const pRef =
            !wasActive && data.post_id
              ? adminDb!.collection('community_posts').doc(data.post_id)
              : null;
          const pSnap = pRef ? await tx.get(pRef) : null;

          tx.update(cRef, { status: 'active' });
          if (pRef && pSnap?.exists) {
            tx.update(pRef, { comment_count: Number(pSnap.data()?.comment_count || 0) + 1 });
          }
        });
        await resolveReportIfPresent();
        break;
      }

      case 'remove_comment': {
        targetType = 'comment';
        const cRef = adminDb.collection('community_comments').doc(effectiveTargetId);
        await adminDb.runTransaction(async (tx: any) => {
          const cSnap = await tx.get(cRef);
          if (!cSnap.exists) {
            throw Object.assign(new Error('Comment not found.'), { status: 404 });
          }
          const data = cSnap.data() || {};
          targetLabel = String(data.body || effectiveTargetId).slice(0, 100);
          const wasActive = data.status === 'active';
          const pRef =
            wasActive && data.post_id
              ? adminDb!.collection('community_posts').doc(data.post_id)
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

      case 'hard_delete_comment': {
        targetType = 'comment';
        const cRef = adminDb.collection('community_comments').doc(effectiveTargetId);
        const cSnap = await cRef.get();
        if (!cSnap.exists) {
          return NextResponse.json({ error: 'Comment not found.' }, { status: 404 });
        }
        const commentData = cSnap.data() || {};
        targetLabel = String(commentData.body || effectiveTargetId).slice(0, 100);

        // Delete associated upvotes & reports (chunk `in` by 10 for firebase-admin@10)
        const targetIds = [effectiveTargetId];
        const upvoteRefs: any[] = [];
        const reportRefs: any[] = [];
        for (let i = 0; i < targetIds.length; i += 10) {
          const chunk = targetIds.slice(i, i + 10);
          const [upSnap, repSnap] = await Promise.all([
            adminDb
              .collection('community_upvotes')
              .where('entity_type', '==', 'comment')
              .where('entity_id', 'in', chunk)
              .get(),
            adminDb
              .collection('community_reports')
              .where('entity_type', '==', 'comment')
              .where('entity_id', 'in', chunk)
              .get(),
          ]);
          upSnap.docs.forEach((d: any) => upvoteRefs.push(d.ref));
          repSnap.docs.forEach((d: any) => reportRefs.push(d.ref));
        }

        const [deletedUpvotes, deletedReports] = await Promise.all([
          deleteDocRefsInBatches(upvoteRefs),
          deleteDocRefsInBatches(reportRefs),
        ]);

        await adminDb.runTransaction(async (tx: any) => {
          const snap = await tx.get(cRef);
          if (!snap.exists) return;
          const cur = snap.data() || {};
          const wasActive = cur.status === 'active';
          const pRef =
            wasActive && cur.post_id
              ? adminDb!.collection('community_posts').doc(cur.post_id)
              : null;
          const pSnap = pRef ? await tx.get(pRef) : null;

          tx.delete(cRef);
          if (pRef && pSnap?.exists) {
            tx.update(pRef, {
              comment_count: Math.max(0, Number(pSnap.data()?.comment_count || 0) - 1),
            });
          }
        });

        await resolveReportIfPresent();
        details = { deleted_upvotes: deletedUpvotes, deleted_reports: deletedReports };
        break;
      }
    }

    await logCommunityAdminAction({
      actor_uid: user.uid,
      actor_email: user.email,
      action: `report_${action}`,
      target_type: targetType,
      target_id: effectiveTargetId,
      target_label: targetLabel,
      reason: reason || undefined,
      details: effectiveReportId ? { report_id: effectiveReportId, ...(details || {}) } : details,
    });

    return NextResponse.json({
      success: true,
      action,
      target_id: effectiveTargetId,
      ...(effectiveReportId ? { report_id: effectiveReportId } : {}),
      ...(details ? { cleanup: details } : {}),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to process report action.' },
      { status: err?.status || 500 }
    );
  }
}
