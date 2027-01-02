import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import { isModerator, requireCommunityUser } from '@/lib/community/server-auth';
import { detectSpamFlags, normalizeHandleLower, sanitizeHandle } from '@/lib/community/moderation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    return NextResponse.json({
      success: true,
      profile: user.profile,
      is_moderator: isModerator(user),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load profile.' },
      { status: err?.status || 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user);
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from editing your profile.' },
        { status: 403 }
      );
    }
    const body = await req.json().catch(() => ({}));

    const handle = sanitizeHandle(String(body?.handle || user.profile.handle));
    const handleLower = normalizeHandleLower(handle);
    if (handle.length < 3 || handleLower.length < 3) {
      return NextResponse.json(
        { error: 'Handle must be at least 3 alphanumeric characters.' },
        { status: 400 }
      );
    }

    const parsedYear = Number(body?.target_year);
    const currentYear = new Date().getFullYear();
    const targetYear =
      Number.isInteger(parsedYear) && parsedYear >= currentYear - 1 && parsedYear <= currentYear + 6
        ? parsedYear
        : user.profile.target_year;

    const bio = String(body?.bio ?? user.profile.bio ?? '').trim().slice(0, 180);
    const optionalSubject = String(body?.optional_subject || '').trim().slice(0, 60);

    // Screen bio / optional subject for promo spam links
    const spamFlags = detectSpamFlags(bio, optionalSubject, handle);
    if (spamFlags.length > 0) {
      return NextResponse.json(
        { error: 'Profile bio or handle cannot contain promotional or invite links.' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const oldHandleLower = normalizeHandleLower(user.profile.handle || '');
    const handleChanged = handle !== user.profile.handle;

    const profileRef = adminDb.collection('community_profiles').doc(user.uid);
    const newHandleRef = adminDb.collection('community_handles').doc(handleLower);
    const oldHandleRef =
      oldHandleLower && oldHandleLower !== handleLower
        ? adminDb.collection('community_handles').doc(oldHandleLower)
        : null;

    await adminDb.runTransaction(async (tx: any) => {
      // All reads MUST run before any writes in Firestore transactions
      const [existingHandleSnap, oldSnap] = await Promise.all([
        tx.get(newHandleRef),
        oldHandleRef ? tx.get(oldHandleRef) : Promise.resolve(null),
      ]);

      if (existingHandleSnap.exists && existingHandleSnap.data()?.user_id !== user.uid) {
        throw Object.assign(new Error('That @handle is already taken. Please choose another.'), {
          status: 409,
        });
      }

      tx.set(newHandleRef, { user_id: user.uid, handle, updated_at: now }, { merge: true });
      if (oldHandleRef && oldSnap?.exists && oldSnap.data()?.user_id === user.uid) {
        tx.delete(oldHandleRef);
      }

      tx.set(
        profileRef,
        {
          handle,
          handle_lower: handleLower,
          bio,
          target_year: targetYear,
          optional_subject: optionalSubject,
          updated_at: now,
        },
        { merge: true }
      );
    });

    // Best-effort backfill of author_handle / owner_handle on existing posts, comments, and channels when renamed
    if (handleChanged) {
      try {
        const [postsSnap, commentsSnap, channelsSnap] = await Promise.all([
          adminDb.collection('community_posts').where('author_id', '==', user.uid).get(),
          adminDb.collection('community_comments').where('author_id', '==', user.uid).get(),
          adminDb.collection('community_channels').where('owner_id', '==', user.uid).get(),
        ]);
        const updates: Array<{ ref: any; data: Record<string, string> }> = [
          ...postsSnap.docs.map((d: any) => ({ ref: d.ref, data: { author_handle: handle } })),
          ...commentsSnap.docs.map((d: any) => ({ ref: d.ref, data: { author_handle: handle } })),
          ...channelsSnap.docs.map((d: any) => ({ ref: d.ref, data: { owner_handle: handle } })),
        ];
        for (let i = 0; i < updates.length; i += 400) {
          const batch = adminDb.batch();
          updates.slice(i, i + 400).forEach((u) => {
            batch.update(u.ref, u.data);
          });
          await batch.commit();
        }
      } catch (backfillErr) {
        console.warn('[community/profile] Handle backfill warning:', backfillErr);
      }
    }

    return NextResponse.json({
      success: true,
      profile: {
        ...user.profile,
        handle,
        handle_lower: handleLower,
        bio,
        target_year: targetYear,
        optional_subject: optionalSubject,
        updated_at: now,
      },
      is_moderator: isModerator(user),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update profile.' },
      { status: err?.status || 500 }
    );
  }
}
