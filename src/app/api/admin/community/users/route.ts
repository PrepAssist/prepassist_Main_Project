import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { logCommunityAdminAction } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { isAdminEmail } from '@/lib/rbac';
import { isValidFirestoreId } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

type UserAction =
  | 'mute'
  | 'unmute'
  | 'suspend'
  | 'unsuspend'
  | 'ban'
  | 'unban'
  | 'set_role';

const VALID_ACTIONS = new Set<UserAction>([
  'mute',
  'unmute',
  'suspend',
  'unsuspend',
  'ban',
  'unban',
  'set_role',
]);

export async function GET(req: NextRequest) {
  try {
    if (!adminDb || !adminAuth) {
      return NextResponse.json({ error: 'Database or Auth not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
    const statusFilter = (req.nextUrl.searchParams.get('status') || 'all').trim().toLowerCase();

    const snap = await adminDb.collection('community_profiles').limit(250).get();
    const rawProfiles = snap.docs.map((doc: any) => {
      const d = doc.data() || {};
      return {
        user_id: String(doc.id),
        handle: String(d.handle || `user_${String(doc.id).slice(0, 6)}`),
        bio: String(d.bio || ''),
        target_year: Number(d.target_year || 0),
        optional_subject: String(d.optional_subject || ''),
        role: String(d.role || 'student'),
        is_muted: Boolean(d.is_muted),
        is_suspended: Boolean(d.is_suspended),
        suspended_reason: String(d.suspended_reason || ''),
        suspended_at: String(d.suspended_at || ''),
        follower_count: Number(d.follower_count || 0),
        following_count: Number(d.following_count || 0),
        post_count: Number(d.post_count || 0),
        created_at: String(d.created_at || ''),
        updated_at: String(d.updated_at || ''),
      };
    });

    // Merge email, disabled, and customClaims.admin from adminAuth.getUsers in chunks of <=100
    const authMap = new Map<string, { email: string; disabled: boolean; isClaimAdmin: boolean }>();
    for (let i = 0; i < rawProfiles.length; i += 100) {
      const chunk = rawProfiles.slice(i, i + 100);
      if (chunk.length === 0) continue;
      try {
        const result = await adminAuth.getUsers(chunk.map((p: any) => ({ uid: p.user_id })));
        for (const rec of result?.users || []) {
          authMap.set(rec.uid, {
            email: String(rec.email || ''),
            disabled: Boolean(rec.disabled),
            isClaimAdmin: Boolean(rec.customClaims?.admin === true),
          });
        }
      } catch (err) {
        console.warn('[admin/community/users GET] adminAuth.getUsers chunk error:', err);
      }
    }

    const enriched = rawProfiles
      .map((p: any) => {
        const authInfo = authMap.get(p.user_id);
        const email = authInfo?.email || '';
        const isBanned = Boolean(authInfo?.disabled);
        const isSystemAdminUser =
          Boolean(authInfo?.isClaimAdmin) || isAdminEmail(email) || p.role === 'admin';
        return {
          ...p,
          email,
          is_banned: isBanned,
          disabled: isBanned,
          is_system_admin: isSystemAdminUser,
        };
      })
      .filter((u: any) => !u.is_system_admin)
      .sort((a: any, b: any) => (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || ''));

    const stats = {
      total: enriched.length,
      active: enriched.filter((u: any) => !u.is_banned && !u.is_suspended && !u.is_muted).length,
      muted: enriched.filter((u: any) => u.is_muted && !u.is_banned).length,
      suspended: enriched.filter((u: any) => u.is_suspended && !u.is_banned).length,
      banned: enriched.filter((u: any) => u.is_banned).length,
    };

    const users = enriched.filter((u: any) => {
      if (statusFilter === 'active' && (u.is_banned || u.is_suspended || u.is_muted)) return false;
      if (statusFilter === 'muted' && (!u.is_muted || u.is_banned)) return false;
      if (statusFilter === 'suspended' && (!u.is_suspended || u.is_banned)) return false;
      if (statusFilter === 'banned' && !u.is_banned) return false;
      if (!q) return true;
      return (
        u.handle.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.user_id.toLowerCase().includes(q) ||
        u.optional_subject.toLowerCase().includes(q)
      );
    });

    return NextResponse.json({ success: true, stats, users });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load community users.' },
      { status: err?.status || 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!adminDb || !adminAuth) {
      return NextResponse.json({ error: 'Database or Auth not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    if (!user.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const targetUid = String(body?.target_uid || '').trim();
    const action = String(body?.action || '').trim() as UserAction;
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const role = typeof body?.role === 'string' ? body.role.trim() : '';

    if (!isValidFirestoreId(targetUid) || !VALID_ACTIONS.has(action)) {
      return NextResponse.json(
        { error: 'Valid target_uid and action are required.' },
        { status: 400 }
      );
    }

    if (action === 'set_role' && role !== 'student' && role !== 'mod') {
      return NextResponse.json(
        { error: "Role must be 'student' or 'mod'." },
        { status: 400 }
      );
    }

    // Prevent self-destructive actions
    if (
      targetUid === user.uid &&
      (action === 'ban' || action === 'suspend' || action === 'mute' || action === 'set_role')
    ) {
      return NextResponse.json(
        { error: `You cannot ${action.replace('_', ' ')} your own admin account.` },
        { status: 400 }
      );
    }

    // Fetch target Auth record to check system admin protection
    let targetAuthRecord: any = null;
    try {
      targetAuthRecord = await adminAuth.getUser(targetUid);
    } catch {
      if (action === 'ban' || action === 'unban') {
        return NextResponse.json({ error: 'Target auth user not found.' }, { status: 404 });
      }
    }

    const targetEmail = String(targetAuthRecord?.email || '');
    const targetIsAdmin =
      targetAuthRecord?.customClaims?.admin === true || isAdminEmail(targetEmail);

    if (
      targetIsAdmin &&
      (action === 'ban' || action === 'suspend' || action === 'mute' || action === 'set_role')
    ) {
      return NextResponse.json(
        { error: 'Cannot restrict or change the role of another system admin account.' },
        { status: 403 }
      );
    }

    const now = new Date().toISOString();
    const profileRef = adminDb.collection('community_profiles').doc(targetUid);
    const profileSnap = await profileRef.get();
    const targetHandle = String(profileSnap.exists ? profileSnap.data()?.handle || '' : '');
    const targetLabel = targetHandle || targetEmail || targetUid;

    switch (action) {
      case 'mute': {
        await profileRef.set(
          { user_id: targetUid, is_muted: true, updated_at: now },
          { merge: true }
        );
        break;
      }
      case 'unmute': {
        await profileRef.set(
          { user_id: targetUid, is_muted: false, updated_at: now },
          { merge: true }
        );
        break;
      }
      case 'suspend': {
        await profileRef.set(
          {
            user_id: targetUid,
            is_suspended: true,
            suspended_reason: reason || 'Suspended by administrator',
            suspended_at: now,
            updated_at: now,
          },
          { merge: true }
        );
        break;
      }
      case 'unsuspend': {
        await profileRef.set(
          {
            user_id: targetUid,
            is_suspended: false,
            suspended_reason: '',
            suspended_at: '',
            updated_at: now,
          },
          { merge: true }
        );
        break;
      }
      case 'ban': {
        await adminAuth.updateUser(targetUid, { disabled: true });
        await adminAuth.revokeRefreshTokens(targetUid);
        await profileRef.set(
          {
            user_id: targetUid,
            is_suspended: true,
            suspended_reason: reason || 'Account banned by administrator',
            suspended_at: now,
            updated_at: now,
          },
          { merge: true }
        );
        break;
      }
      case 'unban': {
        await adminAuth.updateUser(targetUid, { disabled: false });
        await profileRef.set(
          {
            user_id: targetUid,
            is_suspended: false,
            suspended_reason: '',
            suspended_at: '',
            updated_at: now,
          },
          { merge: true }
        );
        break;
      }
      case 'set_role': {
        await profileRef.set(
          { user_id: targetUid, role, updated_at: now },
          { merge: true }
        );
        break;
      }
    }

    await logCommunityAdminAction({
      actor_uid: user.uid,
      actor_email: user.email,
      action: `user_${action}`,
      target_type: 'user',
      target_id: targetUid,
      target_label: targetLabel,
      reason: reason || undefined,
      details: action === 'set_role' ? { role } : undefined,
    });

    return NextResponse.json({
      success: true,
      target_uid: targetUid,
      action,
      ...(action === 'set_role' ? { role } : {}),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to update user.' },
      { status: err?.status || 500 }
    );
  }
}
