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
    const bookmarkRef = adminDb
      .collection('community_bookmarks')
      .doc(`${user.uid}_${postId}`);

    const bookmarked = await adminDb.runTransaction(async (tx: any) => {
      const [postSnap, bmSnap] = await Promise.all([
        tx.get(postRef),
        tx.get(bookmarkRef),
      ]);
      if (!postSnap.exists || postSnap.data()?.status !== 'active') {
        throw Object.assign(new Error('Post not found or unavailable.'), { status: 404 });
      }
      if (postSnap.data()?.visibility === 'private' && postSnap.data()?.author_id !== user.uid) {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }

      if (bmSnap.exists) {
        tx.delete(bookmarkRef);
        return false;
      }
      tx.set(bookmarkRef, {
        user_id: user.uid,
        post_id: postId,
        created_at: new Date().toISOString(),
        created_at_ms: Date.now(),
      });
      return true;
    });

    return NextResponse.json({ success: true, bookmarked });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update bookmark.' },
      { status: err?.status || 500 }
    );
  }
}
