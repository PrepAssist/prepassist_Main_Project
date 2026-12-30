import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { deleteStorageCoverByUrl, requireCommunityUser } from '@/lib/community/server-auth';
import { recomputeRelatedForPost, updateCitedByCounts } from '@/lib/community/matching';
import { isValidFirestoreId, type CommunityPost } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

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

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const { id } = await context.params;
    if (!isValidFirestoreId(id)) {
      return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
    }

    const postRef = adminDb.collection('community_posts').doc(id);

    // 0. Confirm post exists and capture metadata before deleting dependents
    const initialSnap = await postRef.get();
    if (!initialSnap.exists) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }
    const initialPost = initialSnap.data() as CommunityPost;
    const wasPublicActive = initialPost.status === 'active' && initialPost.visibility !== 'private';
    const prevPinnedIds: string[] =
      wasPublicActive && Array.isArray(initialPost.pinned_resource_ids)
        ? initialPost.pinned_resource_ids
        : [];
    const coverUrlToDelete: string | null =
      initialPost.cover_type === 'user_upload' && initialPost.cover_image_url
        ? initialPost.cover_image_url
        : null;

    // 1. Atomically transition public-active -> removed, decrement counters exactly once,
    //    then run reverse related-posts cleanup & cited-by cleanup while postRef still exists.
    if (wasPublicActive) {
      await adminDb.runTransaction(async (tx: any) => {
        const snap = await tx.get(postRef);
        if (!snap.exists) return;
        const cur = snap.data() as CommunityPost;
        if (cur.status !== 'active' || cur.visibility === 'private') return;

        const pRef = cur.author_id
          ? adminDb!.collection('community_profiles').doc(cur.author_id)
          : null;
        const cRef = cur.channel_id
          ? adminDb!.collection('community_channels').doc(cur.channel_id)
          : null;
        const [pSnap, cSnap] = await Promise.all([
          pRef ? tx.get(pRef) : Promise.resolve(null),
          cRef ? tx.get(cRef) : Promise.resolve(null),
        ]);

        tx.update(postRef, { status: 'removed', visibility: 'private', is_pinned: false });
        if (pRef && pSnap?.exists) {
          tx.update(pRef, {
            post_count: Math.max(0, Number(pSnap.data()?.post_count || 0) - 1),
          });
        }
        if (cRef && cSnap?.exists) {
          const cUpdates: Record<string, any> = {
            post_count: Math.max(0, Number(cSnap.data()?.post_count || 0) - 1),
          };
          if (cSnap.data()?.pinned_post_id === id) {
            cUpdates.pinned_post_id = null;
          }
          tx.update(cRef, cUpdates);
        }
      });

      await Promise.all([
        recomputeRelatedForPost(id).catch((e) =>
          console.error('[admin/community/posts DELETE] related cleanup error:', e?.message || e)
        ),
        prevPinnedIds.length > 0 ? updateCitedByCounts(prevPinnedIds, []) : Promise.resolve(),
      ]);
    }

    // 2. Cascade delete all dependent records BEFORE removing the post doc
    // (So if any batch/query fails, the admin can safely retry without hitting 404.)
    const [commentsSnap, postUpvotesSnap, bookmarksSnap, restacksSnap, postReportsSnap] =
      await Promise.all([
        adminDb.collection('community_comments').where('post_id', '==', id).get(),
        adminDb
          .collection('community_upvotes')
          .where('entity_type', '==', 'post')
          .where('entity_id', '==', id)
          .get(),
        adminDb.collection('community_bookmarks').where('post_id', '==', id).get(),
        adminDb.collection('community_restacks').where('post_id', '==', id).get(),
        adminDb
          .collection('community_reports')
          .where('entity_type', '==', 'post')
          .where('entity_id', '==', id)
          .get(),
      ]);

    // Also delete upvotes & reports on the deleted comments
    // Chunk by 10 to stay compatible with firebase-admin v10 `in` query limit.
    const commentIds: string[] = commentsSnap.docs.map((d: any) => String(d.id));
    const commentUpvoteRefs: any[] = [];
    const commentReportRefs: any[] = [];
    for (let i = 0; i < commentIds.length; i += 10) {
      const chunk = commentIds.slice(i, i + 10);
      if (chunk.length === 0) continue;
      const [cuSnap, crSnap] = await Promise.all([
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
      cuSnap.docs.forEach((d: any) => commentUpvoteRefs.push(d.ref));
      crSnap.docs.forEach((d: any) => commentReportRefs.push(d.ref));
    }

    const [
      deletedComments,
      deletedUpvotes,
      deletedBookmarks,
      deletedRestacks,
      deletedReports,
    ] = await Promise.all([
      deleteDocRefsInBatches(commentsSnap.docs.map((d: any) => d.ref)),
      deleteDocRefsInBatches([
        ...postUpvotesSnap.docs.map((d: any) => d.ref),
        ...commentUpvoteRefs,
      ]),
      deleteDocRefsInBatches(bookmarksSnap.docs.map((d: any) => d.ref)),
      deleteDocRefsInBatches(restacksSnap.docs.map((d: any) => d.ref)),
      deleteDocRefsInBatches([
        ...postReportsSnap.docs.map((d: any) => d.ref),
        ...commentReportRefs,
      ]),
    ]);

    // 3. Atomically delete the post doc and clear channel pin if still pointing here
    //    (post_count decrements & cited-by updates already executed exactly once in step 1.)
    await adminDb.runTransaction(async (tx: any) => {
      const snap = await tx.get(postRef);
      if (!snap.exists) return;

      const cRef = initialPost.channel_id
        ? adminDb!.collection('community_channels').doc(initialPost.channel_id)
        : null;
      const cSnap = cRef ? await tx.get(cRef) : null;

      tx.delete(postRef);

      if (cRef && cSnap?.exists && cSnap.data()?.pinned_post_id === id) {
        tx.update(cRef, { pinned_post_id: null });
      }
    });

    // 4. Clean up uploaded Storage cover image (non-blocking)
    if (coverUrlToDelete) {
      await deleteStorageCoverByUrl(coverUrlToDelete);
    }

    return NextResponse.json({
      success: true,
      deleted_id: id,
      cleanup: {
        comments: deletedComments,
        upvotes: deletedUpvotes,
        bookmarks: deletedBookmarks,
        restacks: deletedRestacks,
        reports: deletedReports,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to permanently delete post.' },
      { status: err?.status || 500 }
    );
  }
}
