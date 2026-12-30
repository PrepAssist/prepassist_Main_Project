import { adminDb } from '@/lib/firebase-admin';
import type { CommunityChannel } from './types';

export const RESERVED_CHANNEL_SLUGS = new Set([
  'new',
  'admin',
  'api',
  'moderation',
  'channels',
  'channel',
  'settings',
  'u',
  'c',
  'feed',
  'discover',
  'drafts',
  'saved',
  'bookmarks',
  'pricing',
  'login',
  'dashboard',
  'help',
  'support',
  'about',
  'terms',
  'privacy',
]);

/**
 * Sanitizes a raw channel slug into lowercase a-z0-9- (3-32 chars).
 * Returns empty string if invalid or reserved.
 */
export function sanitizeChannelSlug(raw: string | null | undefined): string {
  const slug = String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/^[@/]+/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .slice(0, 32)
    .replace(/^-|-$/g, '');

  if (slug.length < 3) return '';
  if (RESERVED_CHANNEL_SLUGS.has(slug)) return '';
  return slug;
}

/**
 * Parses Firestore subscriptionExpiresAt across number (ms), ISO string,
 * Firestore Timestamp (toDate()), or serialized { seconds }.
 */
export function parseSubscriptionExpiryMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value === 'object') {
    const obj = value as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      const ms = obj.toDate().getTime();
      return Number.isNaN(ms) ? null : ms;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  return null;
}

/**
 * Returns true ONLY when the user has an active, unexpired Ultimate (or Ultra alias) plan.
 * Free, Starter, and Pro plans always return false.
 */
export function isActiveUltimateUser(
  userData: Record<string, any> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!userData) return false;
  const tier = String(userData.tier || '').trim().toLowerCase();
  if (tier !== 'ultimate' && tier !== 'ultra') return false;

  const expiryMs = parseSubscriptionExpiryMs(userData.subscriptionExpiresAt);
  if (expiryMs !== null && expiryMs <= nowMs) {
    return false;
  }
  return true;
}

/**
 * Server-side lookup of a user's active Ultimate subscription status from `users/{uid}`.
 */
export async function getOwnerActiveUltimateStatus(uid: string): Promise<{
  is_ultimate: boolean;
  tier: string;
  expires_at: string | null;
}> {
  if (!adminDb || !uid) {
    return { is_ultimate: false, tier: 'free', expires_at: null };
  }
  const snap = await adminDb.collection('users').doc(uid).get();
  if (!snap.exists) {
    return { is_ultimate: false, tier: 'free', expires_at: null };
  }
  const data = snap.data() || {};
  const tier = String(data.tier || 'free').trim().toLowerCase();
  const expiryMs = parseSubscriptionExpiryMs(data.subscriptionExpiresAt);
  return {
    is_ultimate: isActiveUltimateUser(data),
    tier,
    expires_at: expiryMs !== null ? new Date(expiryMs).toISOString() : null,
  };
}

/**
 * Returns the owner's active (or suspended) channel, ignoring removed channels.
 */
export async function getChannelByOwner(uid: string): Promise<CommunityChannel | null> {
  if (!adminDb || !uid) return null;
  const snap = await adminDb
    .collection('community_channels')
    .where('owner_id', '==', uid)
    .limit(5)
    .get();
  const match = snap.docs
    .map((d: any) => ({ id: d.id, ...d.data() }) as CommunityChannel)
    .find((c: CommunityChannel) => c.status !== 'removed');
  return match || null;
}
