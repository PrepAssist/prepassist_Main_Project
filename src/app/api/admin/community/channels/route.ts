import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { logCommunityAdminAction } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { GS_TAGS, isValidFirestoreId, type GsTag } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

type ChannelAction = 'edit' | 'suspend' | 'restore';
const VALID_ACTIONS = new Set<ChannelAction>(['edit', 'suspend', 'restore']);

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

    const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
    const statusFilter = (req.nextUrl.searchParams.get('status') || 'all').trim().toLowerCase();

    const snap = await adminDb.collection('community_channels').limit(250).get();
    const allChannels = snap.docs
      .map((doc: any) => {
        const d = doc.data() || {};
        return {
          id: String(doc.id),
          owner_id: String(d.owner_id || ''),
          owner_handle: String(d.owner_handle || ''),
          slug: String(d.slug || ''),
          name: String(d.name || 'Untitled channel'),
          tagline: String(d.tagline || ''),
          description: String(d.description || ''),
          gs_focus: Array.isArray(d.gs_focus) ? d.gs_focus : [],
          avatar_url: d.avatar_url || null,
          banner_url: d.banner_url || null,
          pinned_post_id: d.pinned_post_id || null,
          subscriber_count: Number(d.subscriber_count || 0),
          post_count: Number(d.post_count || 0),
          status: String(d.status || 'active'),
          created_at: String(d.created_at || ''),
          created_at_ms: Number(d.created_at_ms || 0),
          updated_at: String(d.updated_at || ''),
          updated_at_ms: Number(d.updated_at_ms || 0),
        };
      })
      .sort((a: any, b: any) => (b.created_at_ms || 0) - (a.created_at_ms || 0));

    const stats = {
      total: allChannels.length,
      active: allChannels.filter((c: any) => c.status === 'active').length,
      suspended: allChannels.filter((c: any) => c.status === 'suspended').length,
      removed: allChannels.filter((c: any) => c.status === 'removed').length,
    };

    const channels = allChannels.filter((c: any) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.owner_handle.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });

    return NextResponse.json({ success: true, stats, channels });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load community channels.' },
      { status: err?.status || 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const channelId = String(body?.channel_id || '').trim();
    const action = String(body?.action || '').trim() as ChannelAction;
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';

    if (!isValidFirestoreId(channelId) || !VALID_ACTIONS.has(action)) {
      return NextResponse.json(
        { error: 'Valid channel_id and action are required.' },
        { status: 400 }
      );
    }

    const channelRef = adminDb.collection('community_channels').doc(channelId);
    const snap = await channelRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const current = snap.data() || {};
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const updates: Record<string, any> = {
      updated_at: nowIso,
      updated_at_ms: nowMs,
    };

    if (action === 'suspend') {
      updates.status = 'suspended';
    } else if (action === 'restore') {
      updates.status = 'active';
    } else if (action === 'edit') {
      if (typeof body?.name === 'string') {
        const name = body.name.trim().slice(0, 80);
        if (name.length < 2) {
          return NextResponse.json({ error: 'Channel name must be at least 2 characters.' }, { status: 400 });
        }
        updates.name = name;
      }
      if (typeof body?.tagline === 'string') {
        updates.tagline = body.tagline.trim().slice(0, 140);
      }
      if (typeof body?.description === 'string') {
        updates.description = body.description.trim().slice(0, 1000);
      }
      if (Array.isArray(body?.gs_focus)) {
        updates.gs_focus = body.gs_focus
          .map((t: any) => String(t))
          .filter((t: string): t is GsTag => GS_TAGS.includes(t as GsTag))
          .slice(0, 3);
      }
      if (body?.pinned_post_id !== undefined) {
        if (body.pinned_post_id === null || body.pinned_post_id === '') {
          updates.pinned_post_id = null;
        } else if (typeof body.pinned_post_id === 'string' && isValidFirestoreId(body.pinned_post_id.trim())) {
          updates.pinned_post_id = body.pinned_post_id.trim();
        } else {
          return NextResponse.json({ error: 'Invalid pinned_post_id.' }, { status: 400 });
        }
      }
    }

    await channelRef.update(updates);

    await logCommunityAdminAction({
      actor_uid: user.uid,
      actor_email: user.email,
      action: `channel_${action}`,
      target_type: 'channel',
      target_id: channelId,
      target_label: String(updates.name || current.name || channelId),
      reason: reason || undefined,
      details: action === 'edit' ? { updated_fields: Object.keys(updates).filter((k) => !k.startsWith('updated_at')) } : undefined,
    });

    return NextResponse.json({
      success: true,
      channel: { id: channelId, ...current, ...updates },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to update channel.' },
      { status: err?.status || 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    let channelId = (req.nextUrl.searchParams.get('channel_id') || '').trim();
    let reason = (req.nextUrl.searchParams.get('reason') || '').trim().slice(0, 500);
    if (!channelId) {
      const body = await req.json().catch(() => ({}));
      channelId = String(body?.channel_id || '').trim();
      if (!reason && typeof body?.reason === 'string') {
        reason = body.reason.trim().slice(0, 500);
      }
    }

    if (!isValidFirestoreId(channelId)) {
      return NextResponse.json({ error: 'Valid channel_id is required.' }, { status: 400 });
    }

    const channelRef = adminDb.collection('community_channels').doc(channelId);
    const snap = await channelRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const current = snap.data() || {};

    // Clear subscriptions in batches <=400 while leaving posts intact
    const subsSnap = await adminDb
      .collection('community_channel_subscriptions')
      .where('channel_id', '==', channelId)
      .get();
    const deletedSubs = await deleteDocRefsInBatches(subsSnap.docs.map((d: any) => d.ref));

    // Release slug & owner lock docs atomically with channel deletion so the slug is freed
    // and the former owner can create a new channel later.
    await adminDb.runTransaction(async (tx: any) => {
      const slugLockRef = current.slug
        ? adminDb!.collection('community_channel_slugs').doc(String(current.slug))
        : null;
      const ownerLockRef = current.owner_id
        ? adminDb!.collection('community_channel_owners').doc(String(current.owner_id))
        : null;

      const [slugSnap, ownerSnap] = await Promise.all([
        slugLockRef ? tx.get(slugLockRef) : Promise.resolve(null),
        ownerLockRef ? tx.get(ownerLockRef) : Promise.resolve(null),
      ]);

      tx.delete(channelRef);
      if (slugLockRef && slugSnap?.exists && slugSnap.data()?.channel_id === channelId) {
        tx.delete(slugLockRef);
      }
      if (ownerLockRef && ownerSnap?.exists && ownerSnap.data()?.channel_id === channelId) {
        tx.delete(ownerLockRef);
      }
    });

    await logCommunityAdminAction({
      actor_uid: user.uid,
      actor_email: user.email,
      action: 'channel_delete',
      target_type: 'channel',
      target_id: channelId,
      target_label: String(current.name || channelId),
      reason: reason || undefined,
      details: { deleted_subscriptions: deletedSubs },
    });

    return NextResponse.json({
      success: true,
      deleted_id: channelId,
      deleted_subscriptions: deletedSubs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to delete channel.' },
      { status: err?.status || 500 }
    );
  }
}
