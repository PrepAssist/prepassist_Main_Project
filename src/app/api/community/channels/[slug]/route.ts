import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import {
  deleteStorageCoverByUrl,
  getOptionalCommunityUser,
  isModerator,
  isOwnedStorageCoverUrl,
  requireCommunityUser,
  sanitizePostForViewer,
} from '@/lib/community/server-auth';
import { detectSpamFlags } from '@/lib/community/moderation';
import {
  getOwnerActiveUltimateStatus,
  sanitizeChannelSlug,
} from '@/lib/community/channels';
import {
  GS_TAGS,
  PRESET_COVERS,
  isValidFirestoreId,
  type CommunityChannel,
  type CommunityPost,
  type GsTag,
} from '@/lib/community/types';

export const dynamic = 'force-dynamic';

const PRESET_URL_SET = new Set(PRESET_COVERS.map((c) => c.url));

async function resolveChannelBySlug(rawSlug: string): Promise<CommunityChannel | null> {
  const slug = sanitizeChannelSlug(rawSlug);
  if (!slug || !adminDb) return null;
  const slugSnap = await adminDb.collection('community_channel_slugs').doc(slug).get();
  if (!slugSnap.exists) return null;
  const channelId = slugSnap.data()?.channel_id;
  if (!channelId) return null;
  const cSnap = await adminDb.collection('community_channels').doc(channelId).get();
  if (!cSnap.exists) return null;
  return { id: cSnap.id, ...cSnap.data() } as CommunityChannel;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const { slug } = await context.params;
    const channel = await resolveChannelBySlug(slug);
    if (!channel || channel.status === 'removed') {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }

    const viewer = await getOptionalCommunityUser(req);
    const mod = isModerator(viewer);
    const isOwner = Boolean(viewer && viewer.uid === channel.owner_id);

    if (channel.status === 'suspended' && !isOwner && !mod) {
      return NextResponse.json({ error: 'Channel is currently unavailable.' }, { status: 404 });
    }

    const [ownerPlan, subSnap, postsSnap] = await Promise.all([
      getOwnerActiveUltimateStatus(channel.owner_id),
      viewer
        ? adminDb
            .collection('community_channel_subscriptions')
            .doc(`${viewer.uid}_${channel.id}`)
            .get()
        : Promise.resolve(null),
      adminDb
        .collection('community_posts')
        .where('channel_id', '==', channel.id)
        .where('status', '==', 'active')
        .orderBy('created_at_ms', 'desc')
        .limit(60)
        .get()
        .catch(() =>
          adminDb
            .collection('community_posts')
            .where('channel_id', '==', channel.id)
            .where('status', '==', 'active')
            .limit(60)
            .get()
        ),
    ]);

    let posts = (postsSnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    })) as CommunityPost[])
      .filter((p) => p.visibility !== 'private')
      .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0));

    // Place pinned welcome post first
    if (channel.pinned_post_id) {
      const pinned = posts.find((p) => p.id === channel.pinned_post_id);
      if (pinned) {
        posts = [pinned, ...posts.filter((p) => p.id !== channel.pinned_post_id)];
      }
    }

    // Annotate viewer engagement states on channel posts
    if (viewer && posts.length > 0) {
      const n = posts.length;
      const refs = [
        ...posts.map((p) => adminDb.collection('community_upvotes').doc(`${viewer.uid}_post_${p.id}`)),
        ...posts.map((p) => adminDb.collection('community_bookmarks').doc(`${viewer.uid}_${p.id}`)),
        ...posts.map((p) => adminDb.collection('community_restacks').doc(`${viewer.uid}_${p.id}`)),
      ];
      const snaps: any[] = [];
      for (let i = 0; i < refs.length; i += 100) {
        const chunk = await adminDb.getAll(...refs.slice(i, i + 100));
        snaps.push(...chunk);
      }
      posts = posts.map((p, idx) =>
        sanitizePostForViewer(
          {
            ...p,
            viewer_has_upvoted: Boolean(snaps[idx]?.exists),
            viewer_has_bookmarked: Boolean(snaps[n + idx]?.exists),
            viewer_has_restacked: Boolean(snaps[2 * n + idx]?.exists),
            viewer_is_following_author: false,
          },
          mod
        )
      );
    } else {
      posts = posts.map((p) => sanitizePostForViewer(p, mod));
    }

    return NextResponse.json({
      success: true,
      channel: {
        ...channel,
        viewer_is_subscribed: Boolean(subSnap?.exists),
      },
      posts,
      is_owner: isOwner,
      is_moderator: mod,
      owner_plan_active: ownerPlan.is_ultimate,
    });
  } catch (err: any) {
    console.error('[community/channels/[slug] GET] Error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to load channel.' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    const { slug } = await context.params;
    const channel = await resolveChannelBySlug(slug);
    if (!channel || channel.status === 'removed') {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }

    if (channel.owner_id !== user.uid) {
      return NextResponse.json(
        { error: 'Only the channel owner can edit channel settings.' },
        { status: 403 }
      );
    }
    if (channel.status === 'suspended') {
      return NextResponse.json(
        { error: 'This channel is currently suspended and cannot be edited.' },
        { status: 403 }
      );
    }
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from editing your channel.' },
        { status: 403 }
      );
    }

    // Strict Ultimate plan gate for editing/maintaining a channel
    const plan = await getOwnerActiveUltimateStatus(user.uid);
    if (!plan.is_ultimate) {
      return NextResponse.json(
        {
          error: 'Your Ultimate plan has expired. Renew to edit your channel.',
          upgrade_required: true,
        },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const nowMs = Date.now();
    const updates: Record<string, any> = {
      updated_at: new Date(nowMs).toISOString(),
      updated_at_ms: nowMs,
    };

    if (typeof body?.name === 'string') {
      const n = body.name.trim();
      if (n.length < 3 || n.length > 60) {
        return NextResponse.json(
          { error: 'Channel name must be between 3 and 60 characters.' },
          { status: 400 }
        );
      }
      updates.name = n;
    }
    if (typeof body?.tagline === 'string') {
      const t = body.tagline.trim();
      if (t.length < 10 || t.length > 220) {
        return NextResponse.json(
          { error: 'Tagline must be between 10 and 220 characters.' },
          { status: 400 }
        );
      }
      updates.tagline = t;
    }
    if (typeof body?.description === 'string') {
      updates.description = body.description.trim().slice(0, 1500);
    }
    if (Array.isArray(body?.gs_focus)) {
      const gf = Array.from(
        new Set(body.gs_focus.filter((t: unknown) => GS_TAGS.includes(t as GsTag)))
      ).slice(0, 3) as GsTag[];
      if (gf.length > 0) updates.gs_focus = gf;
    }

    const flags = detectSpamFlags(
      updates.name ?? channel.name,
      updates.tagline ?? channel.tagline,
      updates.description ?? channel.description
    );
    if (flags.length > 0) {
      return NextResponse.json(
        { error: 'Channel details cannot contain external promo or invite links.' },
        { status: 400 }
      );
    }

    let oldAvatarToDelete: string | null = null;
    let oldBannerToDelete: string | null = null;

    if (body?.avatar_url !== undefined) {
      const url = String(body.avatar_url || '').trim();
      if (!url) {
        if (channel.avatar_url && isOwnedStorageCoverUrl(channel.avatar_url, user.uid)) {
          oldAvatarToDelete = channel.avatar_url;
        }
        updates.avatar_url = null;
      } else if (PRESET_URL_SET.has(url) || isOwnedStorageCoverUrl(url, user.uid)) {
        if (channel.avatar_url && channel.avatar_url !== url && isOwnedStorageCoverUrl(channel.avatar_url, user.uid)) {
          oldAvatarToDelete = channel.avatar_url;
        }
        updates.avatar_url = url;
      } else {
        return NextResponse.json({ error: 'Invalid avatar image URL.' }, { status: 400 });
      }
    }

    if (body?.banner_url !== undefined) {
      const url = String(body.banner_url || '').trim();
      if (!url) {
        if (channel.banner_url && isOwnedStorageCoverUrl(channel.banner_url, user.uid)) {
          oldBannerToDelete = channel.banner_url;
        }
        updates.banner_url = PRESET_COVERS[0].url;
      } else if (PRESET_URL_SET.has(url) || isOwnedStorageCoverUrl(url, user.uid)) {
        if (channel.banner_url && channel.banner_url !== url && isOwnedStorageCoverUrl(channel.banner_url, user.uid)) {
          oldBannerToDelete = channel.banner_url;
        }
        updates.banner_url = url;
      } else {
        return NextResponse.json({ error: 'Invalid banner image URL.' }, { status: 400 });
      }
    }

    if (body?.pinned_post_id !== undefined) {
      const pid = String(body.pinned_post_id || '').trim();
      if (!pid) {
        updates.pinned_post_id = null;
      } else if (!isValidFirestoreId(pid)) {
        return NextResponse.json({ error: 'Invalid pinned_post_id.' }, { status: 400 });
      } else {
        const pSnap = await adminDb.collection('community_posts').doc(pid).get();
        if (
          !pSnap.exists ||
          pSnap.data()?.channel_id !== channel.id ||
          pSnap.data()?.status !== 'active' ||
          pSnap.data()?.visibility === 'private'
        ) {
          return NextResponse.json(
            { error: 'Pinned welcome post must be a public active post in this channel.' },
            { status: 400 }
          );
        }
        updates.pinned_post_id = pid;
      }
    }

    await adminDb.collection('community_channels').doc(channel.id).update(updates);
    await Promise.all([
      oldAvatarToDelete ? deleteStorageCoverByUrl(oldAvatarToDelete) : Promise.resolve(),
      oldBannerToDelete ? deleteStorageCoverByUrl(oldBannerToDelete) : Promise.resolve(),
    ]);

    return NextResponse.json({
      success: true,
      channel: { ...channel, ...updates },
    });
  } catch (err: any) {
    console.error('[community/channels/[slug] PATCH] Error:', err?.message || err);
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to update channel.' },
      { status: err?.status || 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    const { slug } = await context.params;
    const channel = await resolveChannelBySlug(slug);
    if (!channel || channel.status === 'removed') {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }

    if (channel.owner_id !== user.uid && !isModerator(user)) {
      return NextResponse.json(
        { error: 'Only the channel owner or a moderator can remove this channel.' },
        { status: 403 }
      );
    }

    const nowMs = Date.now();
    await adminDb.runTransaction(async (tx: any) => {
      const cRef = adminDb.collection('community_channels').doc(channel.id);
      const sRef = adminDb.collection('community_channel_slugs').doc(channel.slug);
      const oRef = adminDb.collection('community_channel_owners').doc(channel.owner_id);
      tx.update(cRef, {
        status: 'removed',
        updated_at: new Date(nowMs).toISOString(),
        updated_at_ms: nowMs,
      });
      tx.delete(sRef);
      tx.delete(oRef);
    });

    // Clear stale channel references on posts so old links never point to a 404 or reused slug
    try {
      const chPostsSnap = await adminDb
        .collection('community_posts')
        .where('channel_id', '==', channel.id)
        .limit(200)
        .get();
      if (!chPostsSnap.empty) {
        const batch = adminDb.batch();
        for (const docSnap of chPostsSnap.docs) {
          batch.update(docSnap.ref, {
            channel_id: null,
            channel_slug: null,
            channel_name: null,
          });
        }
        await batch.commit();
      }
    } catch (e: any) {
      console.error('[community/channels DELETE] clear posts error:', e?.message || e);
    }

    await Promise.all([
      channel.avatar_url && isOwnedStorageCoverUrl(channel.avatar_url, channel.owner_id)
        ? deleteStorageCoverByUrl(channel.avatar_url)
        : Promise.resolve(),
      channel.banner_url && isOwnedStorageCoverUrl(channel.banner_url, channel.owner_id)
        ? deleteStorageCoverByUrl(channel.banner_url)
        : Promise.resolve(),
    ]);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to remove channel.' },
      { status: err?.status || 500 }
    );
  }
}
