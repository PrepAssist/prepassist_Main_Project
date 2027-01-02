import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import {
  getOptionalCommunityUser,
  isOwnedStorageCoverUrl,
  requireCommunityUser,
} from '@/lib/community/server-auth';
import { detectSpamFlags } from '@/lib/community/moderation';
import {
  getChannelByOwner,
  getOwnerActiveUltimateStatus,
  sanitizeChannelSlug,
} from '@/lib/community/channels';
import {
  GS_TAGS,
  PRESET_COVERS,
  type CommunityChannel,
  type GsTag,
} from '@/lib/community/types';

export const dynamic = 'force-dynamic';

const PRESET_URL_SET = new Set(PRESET_COVERS.map((c) => c.url));

function sanitizeChannelMediaUrl(
  raw: unknown,
  uid: string
): { valid: boolean; url: string | null } {
  const s = String(raw || '').trim();
  if (!s) return { valid: true, url: null };
  if (PRESET_URL_SET.has(s) || isOwnedStorageCoverUrl(s, uid)) {
    return { valid: true, url: s };
  }
  return { valid: false, url: null };
}

export async function GET(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const viewer = await getOptionalCommunityUser(req);
    const { searchParams } = req.nextUrl;
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const gsFilter = (searchParams.get('gs_tag') || 'All').trim();
    const mineOnly = searchParams.get('mine') === '1';

    let viewerPlan = { is_ultimate: false, tier: 'free', expires_at: null as string | null };
    let myChannel: CommunityChannel | null = null;
    if (viewer) {
      [viewerPlan, myChannel] = await Promise.all([
        getOwnerActiveUltimateStatus(viewer.uid),
        getChannelByOwner(viewer.uid),
      ]);
    }

    if (mineOnly) {
      return NextResponse.json({
        success: true,
        my_channel: myChannel,
        plan_tier: viewerPlan.tier,
        is_ultimate: viewerPlan.is_ultimate,
        plan_expires_at: viewerPlan.expires_at,
        can_create_channel: Boolean(
          viewer && !viewer.profile.is_muted && !viewer.profile.is_suspended && !myChannel
        ),
      });
    }

    let channels: CommunityChannel[] = [];
    try {
      const snap = await adminDb
        .collection('community_channels')
        .where('status', '==', 'active')
        .orderBy('subscriber_count', 'desc')
        .limit(100)
        .get();
      channels = snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as CommunityChannel[];
    } catch {
      const snap = await adminDb
        .collection('community_channels')
        .where('status', '==', 'active')
        .limit(100)
        .get();
      channels = (snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as CommunityChannel[]).sort(
        (a: CommunityChannel, b: CommunityChannel) =>
          Number(b.subscriber_count || 0) - Number(a.subscriber_count || 0)
      );
    }

    if (gsFilter !== 'All' && GS_TAGS.includes(gsFilter as GsTag)) {
      channels = channels.filter(
        (c) => Array.isArray(c.gs_focus) && c.gs_focus.includes(gsFilter as GsTag)
      );
    }
    if (q) {
      channels = channels.filter((c) => {
        const hay = `${c.name} ${c.slug} ${c.tagline} ${c.owner_handle}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (viewer && channels.length > 0) {
      const subSnaps = await adminDb.getAll(
        ...channels.map((c) =>
          adminDb.collection('community_channel_subscriptions').doc(`${viewer.uid}_${c.id}`)
        )
      );
      channels = channels.map((c, idx) => ({
        ...c,
        viewer_is_subscribed: Boolean(subSnaps[idx]?.exists),
      }));
    }

    return NextResponse.json({
      success: true,
      channels,
      my_channel: myChannel,
      plan_tier: viewerPlan.tier,
      is_ultimate: viewerPlan.is_ultimate,
      plan_expires_at: viewerPlan.expires_at,
      can_create_channel: Boolean(
        viewer && !viewer.profile.is_muted && !viewer.profile.is_suspended && !myChannel
      ),
    });
  } catch (err: any) {
    console.error('[community/channels GET] Error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to load channels.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user, { check: 'new_channels' });
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from creating a channel.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    if (body?.terms_accepted !== true) {
      return NextResponse.json(
        { error: 'You must read and accept the Channel Terms & Conditions to create a channel.' },
        { status: 400 }
      );
    }
    const name = String(body?.name || '').trim();
    const tagline = String(body?.tagline || '').trim();
    const description = String(body?.description || '').trim().slice(0, 1500);
    const slug = sanitizeChannelSlug(body?.slug || name);

    if (!slug) {
      return NextResponse.json(
        { error: 'Channel URL handle must be 3–32 lowercase letters, numbers, or hyphens and not reserved.' },
        { status: 400 }
      );
    }
    if (name.length < 3 || name.length > 60) {
      return NextResponse.json(
        { error: 'Channel name must be between 3 and 60 characters.' },
        { status: 400 }
      );
    }
    if (tagline.length < 10 || tagline.length > 220) {
      return NextResponse.json(
        { error: 'Tagline must be between 10 and 220 characters.' },
        { status: 400 }
      );
    }

    const rawFocus = Array.isArray(body?.gs_focus) ? body.gs_focus : [];
    const gsFocus = Array.from(
      new Set(rawFocus.filter((t: unknown) => GS_TAGS.includes(t as GsTag)))
    ).slice(0, 3) as GsTag[];
    if (gsFocus.length === 0) {
      gsFocus.push('GS2');
    }

    const spamFlags = detectSpamFlags(name, tagline, description);
    if (spamFlags.length > 0) {
      return NextResponse.json(
        { error: 'Channel details cannot contain external promo or invite links.' },
        { status: 400 }
      );
    }

    const avatarCheck = sanitizeChannelMediaUrl(body?.avatar_url, user.uid);
    const bannerCheck = sanitizeChannelMediaUrl(body?.banner_url, user.uid);
    if (!avatarCheck.valid || !bannerCheck.valid) {
      return NextResponse.json(
        { error: 'Avatar and banner must use a preset cover or an image uploaded via the Community uploader.' },
        { status: 400 }
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const channelRef = adminDb.collection('community_channels').doc();
    const slugRef = adminDb.collection('community_channel_slugs').doc(slug);
    const ownerLockRef = adminDb.collection('community_channel_owners').doc(user.uid);

    const newChannel: CommunityChannel = {
      id: channelRef.id,
      owner_id: user.uid,
      owner_handle: user.profile.handle,
      slug,
      name,
      tagline,
      description,
      gs_focus: gsFocus,
      avatar_url: avatarCheck.url,
      banner_url: bannerCheck.url || PRESET_COVERS[0].url,
      pinned_post_id: null,
      subscriber_count: 0,
      post_count: 0,
      status: 'active',
      created_at: nowIso,
      created_at_ms: nowMs,
      updated_at: nowIso,
      updated_at_ms: nowMs,
    };

    await adminDb.runTransaction(async (tx: any) => {
      const [slugSnap, ownerSnap] = await Promise.all([
        tx.get(slugRef),
        tx.get(ownerLockRef),
      ]);
      if (ownerSnap.exists) {
        throw Object.assign(
          new Error('You already own a channel. Manage your existing channel instead.'),
          { status: 409 }
        );
      }
      if (slugSnap.exists) {
        throw Object.assign(
          new Error('That channel URL handle is already taken. Please pick another.'),
          { status: 409 }
        );
      }
      tx.set(ownerLockRef, {
        channel_id: channelRef.id,
        slug,
        created_at: nowIso,
      });
      tx.set(slugRef, {
        channel_id: channelRef.id,
        owner_id: user.uid,
        created_at: nowIso,
      });
      tx.set(channelRef, {
        ...newChannel,
        terms_accepted: true,
        terms_accepted_at: nowIso,
        terms_version: '2027-01',
      });
    });

    return NextResponse.json({ success: true, channel: newChannel }, { status: 201 });
  } catch (err: any) {
    console.error('[community/channels POST] Error:', err?.message || err);
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to create channel.' },
      { status: err?.status || 500 }
    );
  }
}
