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
    const targetUserId = String(body?.target_user_id || '').trim();

    if (!isValidFirestoreId(targetUserId)) {
      return NextResponse.json({ error: 'Valid target_user_id is required.' }, { status: 400 });
    }
    if (targetUserId === user.uid) {
      return NextResponse.json({ error: 'You cannot follow yourself.' }, { status: 400 });
    }

    const followRef = adminDb
      .collection('community_follows')
      .doc(`${user.uid}_${targetUserId}`);
    const followerProfileRef = adminDb.collection('community_profiles').doc(user.uid);
    const targetProfileRef = adminDb.collection('community_profiles').doc(targetUserId);

    const result = await adminDb.runTransaction(async (tx: any) => {
      const [followSnap, followerSnap, targetSnap] = await Promise.all([
        tx.get(followRef),
        tx.get(followerProfileRef),
        tx.get(targetProfileRef),
      ]);

      if (!targetSnap.exists || !targetSnap.data()?.handle) {
        throw Object.assign(new Error('Target user profile not found.'), { status: 404 });
      }

      const curFollowingCount = Number(followerSnap.data()?.following_count || 0);
      const curFollowerCount = Number(targetSnap.data()?.follower_count || 0);

      if (followSnap.exists) {
        tx.delete(followRef);
        const nextFollowerCount = Math.max(0, curFollowerCount - 1);
        const nextFollowingCount = Math.max(0, curFollowingCount - 1);
        tx.set(followerProfileRef, { following_count: nextFollowingCount }, { merge: true });
        tx.set(targetProfileRef, { follower_count: nextFollowerCount }, { merge: true });
        return {
          following: false,
          follower_count: nextFollowerCount,
          following_count: nextFollowingCount,
        };
      } else {
        tx.set(followRef, {
          follower_id: user.uid,
          following_id: targetUserId,
          created_at: new Date().toISOString(),
        });
        const nextFollowerCount = curFollowerCount + 1;
        const nextFollowingCount = curFollowingCount + 1;
        tx.set(followerProfileRef, { following_count: nextFollowingCount }, { merge: true });
        tx.set(targetProfileRef, { follower_count: nextFollowerCount }, { merge: true });
        return {
          following: true,
          follower_count: nextFollowerCount,
          following_count: nextFollowingCount,
        };
      }
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update follow status.' },
      { status: err?.status || 500 }
    );
  }
}
