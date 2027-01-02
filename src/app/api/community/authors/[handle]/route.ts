import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { getOptionalCommunityUser, isModerator, sanitizePostForViewer } from '@/lib/community/server-auth';
import { normalizeHandleLower } from '@/lib/community/moderation';
import type { CommunityPost, CommunityProfile } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ handle: string }> }
) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const { handle: rawHandle } = await context.params;
    const decoded = decodeURIComponent(rawHandle || '').replace(/^@+/, '').trim();
    const handleLower = normalizeHandleLower(decoded);
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid handle.' }, { status: 400 });
    }

    const viewer = await getOptionalCommunityUser(req);
    const mod = isModerator(viewer);

    // Try canonical handle_lower reservation doc first, then fallback queries
    let authorId: string | null = null;
    let pData: CommunityProfile | null = null;

    if (handleLower) {
      const handleSnap = await adminDb.collection('community_handles').doc(handleLower).get();
      if (handleSnap.exists && handleSnap.data()?.user_id) {
        const uid = handleSnap.data().user_id;
        const profSnap = await adminDb.collection('community_profiles').doc(uid).get();
        if (profSnap.exists) {
          authorId = profSnap.id;
          pData = profSnap.data() as CommunityProfile;
        }
      }
    }

    if (!authorId) {
      let profileSnap = await adminDb
        .collection('community_profiles')
        .where('handle_lower', '==', handleLower)
        .limit(1)
        .get();

      if (profileSnap.empty) {
        profileSnap = await adminDb
          .collection('community_profiles')
          .where('handle', '==', decoded)
          .limit(1)
          .get();
      }

      if (profileSnap.empty) {
        return NextResponse.json({ error: 'Writer not found.' }, { status: 404 });
      }
      authorId = profileSnap.docs[0].id;
      pData = profileSnap.docs[0].data() as CommunityProfile;
    }

    // Never expose system admin accounts as public Community Hub profiles
    if (pData?.role === 'admin') {
      return NextResponse.json({ error: 'Writer not found.' }, { status: 404 });
    }

    const postsSnap = await adminDb
      .collection('community_posts')
      .where('author_id', '==', authorId)
      .limit(100)
      .get();

    const isSelf = Boolean(viewer && viewer.uid === authorId);
    let posts = (postsSnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    })) as CommunityPost[])
      .filter((p) => p.status === 'active' && (isSelf || mod || p.visibility !== 'private'))
      .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0))
      .slice(0, 50)
      .map((p) => sanitizePostForViewer(p, mod));

    let isFollowing = false;
    if (viewer) {
      if (viewer.uid !== authorId) {
        const followSnap = await adminDb
          .collection('community_follows')
          .doc(`${viewer.uid}_${authorId}`)
          .get();
        isFollowing = followSnap.exists;
      }

      if (posts.length > 0) {
        const refs = [
          ...posts.map((p) => adminDb.collection('community_upvotes').doc(`${viewer.uid}_post_${p.id}`)),
          ...posts.map((p) => adminDb.collection('community_bookmarks').doc(`${viewer.uid}_${p.id}`)),
          ...posts.map((p) => adminDb.collection('community_restacks').doc(`${viewer.uid}_${p.id}`)),
        ];
        const snaps = await adminDb.getAll(...refs);
        const n = posts.length;
        posts = posts.map((p, idx) => ({
          ...p,
          viewer_has_upvoted: snaps[idx]?.exists || false,
          viewer_has_bookmarked: snaps[n + idx]?.exists || false,
          viewer_has_restacked: snaps[2 * n + idx]?.exists || false,
          viewer_is_following_author: isFollowing,
        }));
      }
    }

    const profile: CommunityProfile = {
      user_id: authorId!,
      handle: pData!.handle,
      bio: pData!.bio || '',
      target_year: Number(pData!.target_year) || 2027,
      optional_subject: pData!.optional_subject || '',
      role: pData!.role || 'student',
      follower_count: Number(pData!.follower_count || 0),
      following_count: Number(pData!.following_count || 0),
      post_count: posts.length,
      created_at: pData!.created_at || new Date().toISOString(),
      updated_at: pData!.updated_at || new Date().toISOString(),
      viewer_is_following: isFollowing,
      ...(mod ? { is_muted: Boolean(pData!.is_muted) } : {}),
    };

    return NextResponse.json({
      success: true,
      profile,
      posts,
      is_self: isSelf,
    });
  } catch (err: any) {
    console.error('[community/authors GET] Error:', err?.message || err);
    return NextResponse.json(
      { error: 'Failed to load writer profile.' },
      { status: 500 }
    );
  }
}
