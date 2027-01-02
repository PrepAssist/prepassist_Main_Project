import { NextRequest } from 'next/server';
import { adminAuth, adminDb, adminStorage } from '@/lib/firebase-admin';
import { isAdminEmail } from '@/lib/rbac';
import type { CommunityComment, CommunityPost, CommunityProfile, CommunityRole } from './types';
import { defaultHandleFromEmailOrUid, normalizeHandleLower } from './moderation';

export interface VerifiedCommunityUser {
  uid: string;
  email: string | null;
  name: string | null;
  isSystemAdmin: boolean;
  profile: CommunityProfile;
}

export function extractBearerToken(req: Request | NextRequest): string | null {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

export async function getOptionalCommunityUser(req: Request | NextRequest): Promise<VerifiedCommunityUser | null> {
  const token = extractBearerToken(req);
  if (!token || !adminAuth || !adminDb) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    if (!decoded?.uid) return null;
    return await buildVerifiedUser(decoded);
  } catch {
    return null;
  }
}

export async function requireCommunityUser(req: Request | NextRequest): Promise<VerifiedCommunityUser> {
  if (!adminAuth || !adminDb) {
    throw Object.assign(new Error('Server database not initialized.'), { status: 500 });
  }
  const token = extractBearerToken(req);
  if (!token) {
    throw Object.assign(new Error('Authentication required. Please sign in.'), { status: 401 });
  }
  const decoded = await adminAuth.verifyIdToken(token, true).catch(() => null);
  if (!decoded?.uid) {
    throw Object.assign(new Error('Invalid or expired session token.'), { status: 401 });
  }
  return await buildVerifiedUser(decoded);
}

async function reserveUniqueInitialHandle(baseHandle: string, uid: string): Promise<{ handle: string; handleLower: string }> {
  const cleanBase = baseHandle.slice(0, 22) || `aspirant_${uid.slice(0, 6)}`;
  const candidates = [
    cleanBase,
    `${cleanBase}_${uid.slice(0, 4)}`,
    `aspirant_${uid.slice(0, 8)}`,
    `aspirant_${uid.slice(0, 6)}_${Date.now().toString(36).slice(-4)}`,
  ];

  for (const cand of candidates) {
    const lower = normalizeHandleLower(cand);
    if (lower.length < 3) continue;
    const handleRef = adminDb.collection('community_handles').doc(lower);
    const reserved = await adminDb.runTransaction(async (tx: any) => {
      const snap = await tx.get(handleRef);
      if (snap.exists && snap.data()?.user_id !== uid) return false;
      tx.set(handleRef, { user_id: uid, handle: cand, updated_at: new Date().toISOString() }, { merge: true });
      return true;
    }).catch(() => false);
    if (reserved) return { handle: cand, handleLower: lower };
  }

  const fallback = `aspirant_${uid.slice(0, 10)}`;
  return { handle: fallback, handleLower: fallback.toLowerCase() };
}

async function buildVerifiedUser(decoded: {
  uid: string;
  email?: string;
  email_verified?: boolean;
  admin?: boolean;
  name?: string;
}): Promise<VerifiedCommunityUser> {
  const uid = decoded.uid;
  const email = decoded.email || null;
  const name = decoded.name || null;
  // Require verified email for email-based admin checks, or explicit Firebase custom claim
  const isSystemAdmin =
    decoded.admin === true ||
    (decoded.email_verified === true && isAdminEmail(email));

  const profileRef = adminDb.collection('community_profiles').doc(uid);
  const snap = await profileRef.get();

  // System admins must never be auto-registered as public Community Hub users
  if (isSystemAdmin && (!snap.exists || !snap.data()?.handle)) {
    const now = new Date().toISOString();
    const profile: CommunityProfile = {
      user_id: uid,
      handle: 'admin',
      handle_lower: 'admin',
      bio: '',
      target_year: new Date().getFullYear() + 1,
      optional_subject: '',
      role: 'admin',
      is_muted: false,
      is_suspended: false,
      follower_count: 0,
      following_count: 0,
      post_count: 0,
      created_at: now,
      updated_at: now,
    };
    return { uid, email, name, isSystemAdmin, profile };
  }

  let profile: CommunityProfile;
  if (snap.exists && snap.data()?.handle) {
    const data = snap.data() as CommunityProfile;
    const effectiveRole: CommunityRole = isSystemAdmin ? 'admin' : data.role || 'student';
    profile = {
      user_id: uid,
      handle: data.handle,
      handle_lower: data.handle_lower || normalizeHandleLower(data.handle),
      bio: data.bio || '',
      target_year: Number(data.target_year) || 2027,
      optional_subject: data.optional_subject || '',
      role: effectiveRole,
      is_muted: Boolean(data.is_muted),
      is_suspended: Boolean(data.is_suspended),
      suspended_reason: data.suspended_reason || '',
      suspended_at: data.suspended_at || '',
      follower_count: Number(data.follower_count || 0),
      following_count: Number(data.following_count || 0),
      post_count: Number(data.post_count || 0),
      created_at: data.created_at || new Date().toISOString(),
      updated_at: data.updated_at || new Date().toISOString(),
    };
  } else {
    const existingData = snap.exists ? snap.data() : {};
    const now = new Date().toISOString();
    let existingName = name;
    try {
      const userSnap = await adminDb.collection('users').doc(uid).get();
      if (userSnap.exists) {
        const ud = userSnap.data();
        existingName = ud?.fullName || ud?.displayName || name;
      }
    } catch {
      // ignore
    }

    const baseHandle = defaultHandleFromEmailOrUid(email, existingName, uid);
    const { handle, handleLower } = await reserveUniqueInitialHandle(baseHandle, uid);

    profile = {
      user_id: uid,
      handle,
      handle_lower: handleLower,
      bio: existingData?.bio || '',
      target_year: Number(existingData?.target_year) || new Date().getFullYear() + 1,
      optional_subject: existingData?.optional_subject || '',
      role: isSystemAdmin ? 'admin' : existingData?.role || 'student',
      is_muted: Boolean(existingData?.is_muted),
      is_suspended: Boolean(existingData?.is_suspended),
      suspended_reason: existingData?.suspended_reason || '',
      suspended_at: existingData?.suspended_at || '',
      follower_count: Number(existingData?.follower_count || 0),
      following_count: Number(existingData?.following_count || 0),
      post_count: Number(existingData?.post_count || 0),
      created_at: existingData?.created_at || now,
      updated_at: now,
    };
    await profileRef.set(profile, { merge: true });
  }

  return { uid, email, name, isSystemAdmin, profile };
}

export function isModerator(user: VerifiedCommunityUser | null): boolean {
  if (!user) return false;
  if (user.profile.is_muted) return false;
  if (user.profile.is_suspended) return false;
  return user.isSystemAdmin || user.profile.role === 'mod' || user.profile.role === 'admin';
}

export function assertNotSuspended(user: VerifiedCommunityUser): void {
  if (user.profile.is_suspended) {
    const reason = (user.profile.suspended_reason || '').trim();
    const message = reason
      ? `Your community account is suspended: ${reason}`
      : 'Your community account is suspended. Please contact support for assistance.';
    throw Object.assign(new Error(message), { status: 403 });
  }
}

/**
 * Verifies a custom cover_image_url belongs strictly to this app's Firebase Storage bucket
 * under community_covers/{uid}/... so arbitrary external tracking/copyrighted URLs are rejected.
 */
export function isOwnedStorageCoverUrl(url: string, uid: string): boolean {
  if (!url || !adminStorage) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'firebasestorage.googleapis.com') {
      return false;
    }
    const bucketName = adminStorage.bucket().name;
    const prefix = `/v0/b/${bucketName}/o/`;
    if (!parsed.pathname.startsWith(prefix)) return false;
    const objectPath = decodeURIComponent(parsed.pathname.slice(prefix.length));
    if (objectPath.includes('..') || objectPath.includes('\\') || objectPath.includes('\0')) {
      return false;
    }
    return objectPath.startsWith(`community_covers/${uid}/`);
  } catch {
    return false;
  }
}

/**
 * Extracts and deletes a community_covers/{uid}/... object from Firebase Storage when a cover
 * is stripped or a post is removed.
 */
export async function deleteStorageCoverByUrl(url: string | null | undefined): Promise<void> {
  if (!url || !adminStorage) return;
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'firebasestorage.googleapis.com') return;
    const bucket = adminStorage.bucket();
    const prefix = `/v0/b/${bucket.name}/o/`;
    if (!parsed.pathname.startsWith(prefix)) return;
    const objectPath = decodeURIComponent(parsed.pathname.slice(prefix.length));
    if (objectPath.includes('..') || objectPath.includes('\\') || objectPath.includes('\0')) {
      return;
    }
    if (!objectPath.startsWith('community_covers/')) return;
    await bucket.file(objectPath).delete({ ignoreNotFound: true });
  } catch (err) {
    console.warn('[community] Failed to delete storage cover object:', err);
  }
}

export function sanitizePostForViewer(post: CommunityPost, includeModFields: boolean): CommunityPost {
  if (includeModFields) return post;
  const { spam_flags: _omit, ...rest } = post;
  return rest;
}

export function sanitizeCommentForViewer(comment: CommunityComment, includeModFields: boolean): CommunityComment {
  if (includeModFields) return comment;
  const { spam_flags: _omit, ...rest } = comment;
  return rest;
}
