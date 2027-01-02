import { adminDb } from '@/lib/firebase-admin';
import { assertNotSuspended, isModerator, type VerifiedCommunityUser } from './server-auth';
import type { CommunityAdminLog, CommunitySettings } from './types';

export const DEFAULT_COMMUNITY_SETTINGS: CommunitySettings = {
  banner_enabled: false,
  banner_text: '',
  banner_link_url: '',
  banner_link_label: '',
  banner_tone: 'info',
  disable_new_posts: false,
  disable_new_comments: false,
  disable_new_channels: false,
  maintenance_mode: false,
  maintenance_message: '',
};

const VALID_BANNER_TONES = new Set<CommunitySettings['banner_tone']>(['info', 'warning', 'urgent']);

export async function getCommunitySettings(): Promise<CommunitySettings> {
  if (!adminDb) return { ...DEFAULT_COMMUNITY_SETTINGS };
  try {
    const snap = await adminDb.collection('community_config').doc('global').get();
    if (!snap.exists) return { ...DEFAULT_COMMUNITY_SETTINGS };
    const data = snap.data() || {};
    const tone = VALID_BANNER_TONES.has(data.banner_tone) ? data.banner_tone : 'info';
    return {
      banner_enabled: Boolean(data.banner_enabled),
      banner_text: typeof data.banner_text === 'string' ? data.banner_text : '',
      banner_link_url: typeof data.banner_link_url === 'string' ? data.banner_link_url : '',
      banner_link_label: typeof data.banner_link_label === 'string' ? data.banner_link_label : '',
      banner_tone: tone,
      disable_new_posts: Boolean(data.disable_new_posts),
      disable_new_comments: Boolean(data.disable_new_comments),
      disable_new_channels: Boolean(data.disable_new_channels),
      maintenance_mode: Boolean(data.maintenance_mode),
      maintenance_message: typeof data.maintenance_message === 'string' ? data.maintenance_message : '',
      updated_at: typeof data.updated_at === 'string' ? data.updated_at : undefined,
      updated_by: typeof data.updated_by === 'string' ? data.updated_by : undefined,
    };
  } catch (err) {
    console.warn('[community/admin-audit] Failed to read community_config/global:', err);
    return { ...DEFAULT_COMMUNITY_SETTINGS };
  }
}

export async function assertCommunityWriteAllowed(
  user: VerifiedCommunityUser,
  options?: { check?: 'new_posts' | 'new_comments' | 'new_channels' }
): Promise<void> {
  assertNotSuspended(user);
  if (isModerator(user)) return;

  const settings = await getCommunitySettings();
  if (settings.maintenance_mode) {
    const msg =
      (settings.maintenance_message || '').trim() ||
      'Community is temporarily in maintenance mode. Please check back shortly.';
    throw Object.assign(new Error(msg), { status: 503 });
  }
  if (options?.check === 'new_posts' && settings.disable_new_posts) {
    throw Object.assign(new Error('New posts are temporarily paused by administrators.'), {
      status: 403,
    });
  }
  if (options?.check === 'new_comments' && settings.disable_new_comments) {
    throw Object.assign(new Error('New comments are temporarily paused by administrators.'), {
      status: 403,
    });
  }
  if (options?.check === 'new_channels' && settings.disable_new_channels) {
    throw Object.assign(new Error('Creating new channels is temporarily paused by administrators.'), {
      status: 403,
    });
  }
}

export interface LogCommunityAdminActionInput {
  actor_uid: string;
  actor_email: string | null | undefined;
  action: string;
  target_type: CommunityAdminLog['target_type'];
  target_id: string;
  target_label?: string;
  reason?: string;
  details?: Record<string, any>;
}

export async function logCommunityAdminAction(input: LogCommunityAdminActionInput): Promise<void> {
  if (!adminDb) return;
  try {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const ref = adminDb.collection('community_admin_logs').doc();
    const entry: CommunityAdminLog = {
      id: ref.id,
      actor_uid: String(input.actor_uid || ''),
      actor_email: String(input.actor_email || ''),
      action: String(input.action || ''),
      target_type: input.target_type,
      target_id: String(input.target_id || ''),
      created_at: nowIso,
      created_at_ms: nowMs,
    };
    if (input.target_label !== undefined && input.target_label !== '') {
      entry.target_label = String(input.target_label).slice(0, 200);
    }
    if (input.reason !== undefined && input.reason !== '') {
      entry.reason = String(input.reason).slice(0, 500);
    }
    if (input.details !== undefined) {
      entry.details = input.details;
    }
    await ref.set(entry);
  } catch (err) {
    console.warn('[community/admin-audit] Failed to write admin log:', err);
  }
}
