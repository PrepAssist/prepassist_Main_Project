import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { isValidFirestoreId } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user);
    const body = await req.json().catch(() => ({}));
    const entityType = body?.entity_type === 'comment' ? 'comment' : body?.entity_type === 'post' ? 'post' : null;
    const entityId = String(body?.entity_id || '').trim();

    if (!entityType || !isValidFirestoreId(entityId)) {
      return NextResponse.json(
        { error: 'Valid entity_type (post/comment) and entity_id are required.' },
        { status: 400 }
      );
    }

    const collectionName = entityType === 'post' ? 'community_posts' : 'community_comments';
    const targetRef = adminDb.collection(collectionName).doc(entityId);
    const upvoteRef = adminDb
      .collection('community_upvotes')
      .doc(`${user.uid}_${entityType}_${entityId}`);

    const result = await adminDb.runTransaction(async (tx: any) => {
      const [targetSnap, upvoteSnap] = await Promise.all([
        tx.get(targetRef),
        tx.get(upvoteRef),
      ]);

      if (!targetSnap.exists || targetSnap.data()?.status !== 'active') {
        throw Object.assign(new Error(`${entityType} not found or unavailable.`), { status: 404 });
      }
      if (entityType === 'post' && targetSnap.data()?.visibility === 'private' && targetSnap.data()?.author_id !== user.uid) {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }
      if (entityType === 'comment' && targetSnap.data()?.post_id) {
        const parentPostSnap = await tx.get(
          adminDb.collection('community_posts').doc(targetSnap.data().post_id)
        );
        if (
          parentPostSnap.exists &&
          parentPostSnap.data()?.visibility === 'private' &&
          parentPostSnap.data()?.author_id !== user.uid
        ) {
          throw Object.assign(new Error('Comment not found.'), { status: 404 });
        }
      }

      const currentCount = Number(targetSnap.data()?.upvote_count || 0);

      if (upvoteSnap.exists) {
        tx.delete(upvoteRef);
        const nextCount = Math.max(0, currentCount - 1);
        tx.update(targetRef, { upvote_count: nextCount });
        return { upvoted: false, upvote_count: nextCount };
      } else {
        tx.set(upvoteRef, {
          user_id: user.uid,
          entity_type: entityType,
          entity_id: entityId,
          created_at: new Date().toISOString(),
        });
        const nextCount = currentCount + 1;
        tx.update(targetRef, { upvote_count: nextCount });
        return { upvoted: true, upvote_count: nextCount };
      }
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update upvote.' },
      { status: err?.status || 500 }
    );
  }
}
