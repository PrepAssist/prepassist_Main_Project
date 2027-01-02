import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { sanitizeChannelSlug } from '@/lib/community/channels';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user);
    const { slug: rawSlug } = await context.params;
    const slug = sanitizeChannelSlug(rawSlug);
    if (!slug) {
      return NextResponse.json({ error: 'Invalid channel.' }, { status: 400 });
    }

    const slugSnap = await adminDb.collection('community_channel_slugs').doc(slug).get();
    if (!slugSnap.exists) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const channelId = String(slugSnap.data()?.channel_id || '').trim();
    if (!channelId || channelId.includes('/')) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const channelRef = adminDb.collection('community_channels').doc(channelId);
    const subRef = adminDb
      .collection('community_channel_subscriptions')
      .doc(`${user.uid}_${channelId}`);

    const result = await adminDb.runTransaction(async (tx: any) => {
      const [cSnap, sSnap] = await Promise.all([tx.get(channelRef), tx.get(subRef)]);
      if (!cSnap.exists || cSnap.data()?.status !== 'active') {
        throw Object.assign(new Error('Channel not found.'), { status: 404 });
      }
      if (cSnap.data()?.owner_id === user.uid) {
        throw Object.assign(new Error('You cannot subscribe to your own channel.'), { status: 400 });
      }
      const curCount = Number(cSnap.data()?.subscriber_count || 0);
      if (sSnap.exists) {
        tx.delete(subRef);
        const nextCount = Math.max(0, curCount - 1);
        tx.update(channelRef, { subscriber_count: nextCount });
        return { subscribed: false, subscriber_count: nextCount };
      } else {
        tx.set(subRef, {
          user_id: user.uid,
          channel_id: channelId,
          created_at: new Date().toISOString(),
        });
        const nextCount = curCount + 1;
        tx.update(channelRef, { subscriber_count: nextCount });
        return { subscribed: true, subscriber_count: nextCount };
      }
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to update subscription.' },
      { status: err?.status || 500 }
    );
  }
}
