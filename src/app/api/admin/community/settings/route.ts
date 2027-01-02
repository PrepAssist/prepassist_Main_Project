import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { getCommunitySettings, logCommunityAdminAction } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { type CommunityAdminLog, type CommunitySettings } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

function sanitizeBannerLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const VALID_TONES = new Set<CommunitySettings['banner_tone']>(['info', 'warning', 'urgent']);

export async function GET(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const [settings, logsSnap] = await Promise.all([
      getCommunitySettings(),
      adminDb
        .collection('community_admin_logs')
        .orderBy('created_at_ms', 'desc')
        .limit(100)
        .get(),
    ]);

    const logs: CommunityAdminLog[] = logsSnap.docs.map((doc: any) => ({
      id: doc.id,
      ...(doc.data() || {}),
    })) as CommunityAdminLog[];

    return NextResponse.json({ success: true, settings, logs });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load community settings.' },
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
    const current = await getCommunitySettings();

    const bannerTone = VALID_TONES.has(body?.banner_tone)
      ? (body.banner_tone as CommunitySettings['banner_tone'])
      : current.banner_tone;

    let bannerLinkUrl = current.banner_link_url || '';
    if (body?.banner_link_url !== undefined) {
      const rawUrl = String(body.banner_link_url || '').trim();
      const safe = sanitizeBannerLinkUrl(rawUrl);
      if (safe === null) {
        return NextResponse.json(
          { error: 'banner_link_url must be a valid https:// URL or relative /path.' },
          { status: 400 }
        );
      }
      bannerLinkUrl = safe;
    }

    const now = new Date().toISOString();
    const updated: CommunitySettings = {
      banner_enabled:
        body?.banner_enabled !== undefined ? Boolean(body.banner_enabled) : current.banner_enabled,
      banner_text:
        body?.banner_text !== undefined
          ? String(body.banner_text || '').trim().slice(0, 300)
          : current.banner_text,
      banner_link_url: bannerLinkUrl,
      banner_link_label:
        body?.banner_link_label !== undefined
          ? String(body.banner_link_label || '').trim().slice(0, 60)
          : current.banner_link_label || '',
      banner_tone: bannerTone,
      disable_new_posts:
        body?.disable_new_posts !== undefined
          ? Boolean(body.disable_new_posts)
          : current.disable_new_posts,
      disable_new_comments:
        body?.disable_new_comments !== undefined
          ? Boolean(body.disable_new_comments)
          : current.disable_new_comments,
      disable_new_channels:
        body?.disable_new_channels !== undefined
          ? Boolean(body.disable_new_channels)
          : current.disable_new_channels,
      maintenance_mode:
        body?.maintenance_mode !== undefined
          ? Boolean(body.maintenance_mode)
          : current.maintenance_mode,
      maintenance_message:
        body?.maintenance_message !== undefined
          ? String(body.maintenance_message || '').trim().slice(0, 400)
          : current.maintenance_message || '',
      updated_at: now,
      updated_by: user.email || user.uid,
    };

    await adminDb.collection('community_config').doc('global').set(updated, { merge: true });

    await logCommunityAdminAction({
      actor_uid: user.uid,
      actor_email: user.email,
      action: 'settings_update',
      target_type: 'settings',
      target_id: 'global',
      target_label: 'Community Global Settings',
      details: {
        banner_enabled: updated.banner_enabled,
        banner_tone: updated.banner_tone,
        disable_new_posts: updated.disable_new_posts,
        disable_new_comments: updated.disable_new_comments,
        disable_new_channels: updated.disable_new_channels,
        maintenance_mode: updated.maintenance_mode,
      },
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to update community settings.' },
      { status: err?.status || 500 }
    );
  }
}
