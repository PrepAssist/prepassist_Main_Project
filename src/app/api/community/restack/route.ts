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
    const postId = String(body?.post_id || '').trim();

    if (!isValidFirestoreId(postId)) {
      return NextResponse.json({ error: 'Valid post_id is required.' }, { status: 400 });
    }

    const postRef = adminDb.collection('community_posts').doc(postId);
    const restackRef = adminDb
      .collection('community_restacks')
      .doc(`${user.uid}_${postId}`);

    const result = await adminDb.runTransaction(async (tx: any) => {
      const [postSnap, restackSnap] = await Promise.all([
        tx.get(postRef),
        tx.get(restackRef),
      ]);

      if (!postSnap.exists || postSnap.data()?.status !== 'active') {
        throw Object.assign(new Error('Post not found or unavailable.'), { status: 404 });
      }
      if (postSnap.data()?.visibility === 'private') {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }

      const curCount = Number(postSnap.data()?.restack_count || 0);
      if (restackSnap.exists) {
        tx.delete(restackRef);
        const nextCount = Math.max(0, curCount - 1);
        tx.update(postRef, { restack_count: nextCount });
        return { restacked: false, restack_count: nextCount };
      } else {
        tx.set(restackRef, {
          user_id: user.uid,
          post_id: postId,
          created_at: new Date().toISOString(),
          created_at_ms: Date.now(),
        });
        const nextCount = curCount + 1;
        tx.update(postRef, { restack_count: nextCount });
        return { restacked: true, restack_count: nextCount };
      }
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update restack.' },
      { status: err?.status || 500 }
    );
  }
}
