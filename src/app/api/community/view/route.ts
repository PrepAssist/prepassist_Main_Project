import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { isValidFirestoreId } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

// Best-effort in-process dedup (prevents rapid refresh spam from hammering Firestore transactions)
const recentViews = new Map<string, number>();
const DEDUP_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

export async function POST(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const body = await req.json().catch(() => ({}));
    const postId = String(body?.post_id || '').trim();
    if (!isValidFirestoreId(postId)) {
      return NextResponse.json({ error: 'Valid post_id is required.' }, { status: 400 });
    }

    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'anon';
    const key = `${ip}:${postId}`;
    const now = Date.now();
    const last = recentViews.get(key);
    if (last && now - last < DEDUP_WINDOW_MS) {
      const snap = await adminDb.collection('community_posts').doc(postId).get();
      if (!snap.exists || snap.data()?.status !== 'active' || snap.data()?.visibility === 'private') {
        return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        view_count: Number(snap.data()?.view_count || 0),
        deduplicated: true,
      });
    }

    // Keep map bounded
    if (recentViews.size > 5000) {
      for (const [k, ts] of recentViews.entries()) {
        if (now - ts > DEDUP_WINDOW_MS) recentViews.delete(k);
      }
    }
    recentViews.set(key, now);

    const postRef = adminDb.collection('community_posts').doc(postId);
    const viewCount = await adminDb.runTransaction(async (tx: any) => {
      const snap = await tx.get(postRef);
      if (!snap.exists || snap.data()?.status !== 'active' || snap.data()?.visibility === 'private') return null;
      const next = Number(snap.data()?.view_count || 0) + 1;
      tx.update(postRef, { view_count: next });
      return next;
    });

    if (viewCount === null) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, view_count: viewCount });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Failed to record view.' },
      { status: 500 }
    );
  }
}
