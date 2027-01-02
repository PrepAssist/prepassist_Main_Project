import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { isValidFirestoreId, type CommunityPost, type CommunityProfile } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

/**
 * GET /api/community/profile/connections?type=followers|following|posts|likes|replies|counts|all
 * Returns the authenticated user's own followers, following, subscribed channels, posts, liked posts, or replies.
 */
export async function GET(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const user = await requireCommunityUser(req);
    const type = (req.nextUrl.searchParams.get('type') || 'counts').trim();

    const [followersSnap, followingSnap, postsSnap, subsSnap] = await Promise.all([
      adminDb
        .collection('community_follows')
        .where('following_id', '==', user.uid)
        .limit(200)
        .get(),
      adminDb
        .collection('community_follows')
        .where('follower_id', '==', user.uid)
        .limit(200)
        .get(),
      adminDb
        .collection('community_posts')
        .where('author_id', '==', user.uid)
        .where('status', '==', 'active')
        .limit(200)
        .get(),
      adminDb
        .collection('community_channel_subscriptions')
        .where('user_id', '==', user.uid)
        .limit(200)
        .get(),
    ]);

    const followerIds = followersSnap.docs.map((d: any) => String(d.data()?.follower_id || '')).filter(Boolean);
    const followingIds = followingSnap.docs.map((d: any) => String(d.data()?.following_id || '')).filter(Boolean);
    const subscribedChannelIds = subsSnap.docs
      .map((d: any) => String(d.data()?.channel_id || ''))
      .filter(Boolean);
    const followingSet = new Set(followingIds);

    const counts = {
      follower_count: followerIds.length,
      following_count: followingIds.length,
      post_count: postsSnap.docs.length,
      subscribed_channel_count: subscribedChannelIds.length,
    };

    if (type === 'counts') {
      return NextResponse.json({ success: true, counts });
    }

    if (type === 'all') {
      const fetchProfiles = async (ids: string[]) => {
        if (ids.length === 0) return [];
        const snaps = await adminDb!.getAll(
          ...ids.slice(0, 100).map((id: string) =>
            adminDb!.collection('community_profiles').doc(id)
          )
        );
        return snaps
          .filter((s: any) => s.exists && s.data()?.role !== 'admin')
          .map((s: any) => {
            const d = s.data() || {};
            return {
              user_id: s.id,
              handle: String(d.handle || `user_${String(s.id).slice(0, 6)}`),
              target_year: Number(d.target_year || new Date().getFullYear() + 1),
              optional_subject: String(d.optional_subject || ''),
              viewer_is_following: followingSet.has(s.id),
            };
          });
      };

      const fetchChannels = async (ids: string[]) => {
        if (ids.length === 0) return [];
        const snaps = await adminDb!.getAll(
          ...ids.slice(0, 100).map((id: string) =>
            adminDb!.collection('community_channels').doc(id)
          )
        );
        return snaps
          .filter((s: any) => s.exists && s.data()?.status === 'active')
          .map((s: any) => {
            const c = s.data() || {};
            return {
              id: s.id,
              slug: String(c.slug || ''),
              name: String(c.name || ''),
              owner_handle: String(c.owner_handle || ''),
              logo_url: c.avatar_url || c.logo_url || null,
              subscriber_count: Number(c.subscriber_count || 0),
            };
          })
          .filter((c: any) => c.slug && c.name);
      };

      const [followers, following, subscribed_channels, likesCountSnap, repliesCountSnap] =
        await Promise.all([
          fetchProfiles(followerIds),
          fetchProfiles(followingIds),
          fetchChannels(subscribedChannelIds),
          adminDb
            .collection('community_upvotes')
            .where('user_id', '==', user.uid)
            .where('entity_type', '==', 'post')
            .limit(100)
            .get(),
          adminDb
            .collection('community_comments')
            .where('author_id', '==', user.uid)
            .where('status', '==', 'active')
            .limit(100)
            .get(),
        ]);

      const likedIds: string[] = Array.from(
        new Set<string>(
          likesCountSnap.docs
            .map((d: any) => String(d.data()?.entity_id || ''))
            .filter((id: string) => isValidFirestoreId(id))
        )
      ).slice(0, 100);
      const replyPostIds: string[] = Array.from(
        new Set<string>(
          repliesCountSnap.docs
            .map((d: any) => String(d.data()?.post_id || ''))
            .filter((id: string) => isValidFirestoreId(id))
        )
      ).slice(0, 100);

      const allReferencedPostIds = Array.from(new Set([...likedIds, ...replyPostIds]));
      const chunks: string[][] = [];
      for (let i = 0; i < allReferencedPostIds.length; i += 100) {
        chunks.push(allReferencedPostIds.slice(i, i + 100));
      }
      const visiblePostSet = new Set<string>();
      if (chunks.length > 0) {
        const chunkResults = await Promise.all(
          chunks.map((chunk) =>
            adminDb!.getAll(
              ...chunk.map((id) => adminDb!.collection('community_posts').doc(id))
            )
          )
        );
        for (const snaps of chunkResults) {
          for (const s of snaps) {
            if (!s.exists) continue;
            const d = s.data() || {};
            if (d.status === 'active' && (d.visibility !== 'private' || d.author_id === user.uid)) {
              visiblePostSet.add(s.id);
            }
          }
        }
      }

      const like_count = likedIds.filter((id) => visiblePostSet.has(id)).length;
      const reply_count = repliesCountSnap.docs.filter((d: any) =>
        visiblePostSet.has(String(d.data()?.post_id || ''))
      ).length;

      return NextResponse.json({
        success: true,
        counts: {
          ...counts,
          subscribed_channel_count: subscribed_channels.length,
          like_count,
          reply_count,
        },
        followers,
        following,
        subscribed_channels,
      });
    }

    if (type === 'followers' || type === 'following') {
      const targetIds = type === 'followers' ? followerIds : followingIds;
      let profiles: Array<Pick<CommunityProfile, 'user_id' | 'handle' | 'target_year' | 'optional_subject'> & { viewer_is_following: boolean }> = [];
      if (targetIds.length > 0) {
        const snaps = await adminDb.getAll(
          ...targetIds.slice(0, 100).map((id: string) =>
            adminDb!.collection('community_profiles').doc(id)
          )
        );
        profiles = snaps
          .filter((s: any) => s.exists && s.data()?.role !== 'admin')
          .map((s: any) => {
            const d = s.data() || {};
            return {
              user_id: s.id,
              handle: String(d.handle || `user_${String(s.id).slice(0, 6)}`),
              target_year: Number(d.target_year || new Date().getFullYear() + 1),
              optional_subject: String(d.optional_subject || ''),
              viewer_is_following: followingSet.has(s.id),
            };
          });
      }
      return NextResponse.json({ success: true, counts, users: profiles });
    }

    if (type === 'posts') {
      const draftSnap = await adminDb
        .collection('community_posts')
        .where('author_id', '==', user.uid)
        .where('status', '==', 'draft')
        .limit(100)
        .get();

      const posts = [...postsSnap.docs, ...draftSnap.docs]
        .map((d: any) => {
          const data = d.data() || {};
          return {
            id: d.id,
            title: String(data.title || 'Untitled draft'),
            summary: String(data.summary || ''),
            gs_tag: data.gs_tag || 'GS2',
            status: data.status === 'draft' ? 'draft' : 'active',
            visibility: data.visibility === 'private' ? 'private' : 'public',
            upvote_count: Number(data.upvote_count || 0),
            comment_count: Number(data.comment_count || 0),
            view_count: Number(data.view_count || 0),
            cover_image_url: data.cover_image_url || '/community-covers/parliament.svg',
            cover_type: data.cover_type === 'user_upload' ? 'user_upload' : 'preset',
            created_at: String(data.created_at || ''),
            created_at_ms: Number(data.updated_at_ms || data.created_at_ms || 0),
          };
        })
        .sort((a, b) => b.created_at_ms - a.created_at_ms);

      return NextResponse.json({
        success: true,
        counts: { ...counts, draft_count: draftSnap.docs.length },
        posts,
      });
    }

    if (type === 'likes') {
      const upvotesSnap = await adminDb
        .collection('community_upvotes')
        .where('user_id', '==', user.uid)
        .where('entity_type', '==', 'post')
        .limit(100)
        .get();

      const likedPostIds = upvotesSnap.docs
        .map((d: any) => String(d.data()?.entity_id || ''))
        .filter((id: string) => isValidFirestoreId(id));
      const uniqueIds = Array.from(new Set(likedPostIds)).slice(0, 100);

      let likes: Array<{
        id: string;
        title: string;
        summary: string;
        gs_tag: string;
        author_handle: string;
        upvote_count: number;
        comment_count: number;
        view_count: number;
        created_at: string;
        created_at_ms: number;
      }> = [];

      if (uniqueIds.length > 0) {
        const snaps = await adminDb.getAll(
          ...uniqueIds.map((id) => adminDb!.collection('community_posts').doc(id))
        );
        likes = snaps
          .filter((s: any) => {
            if (!s.exists) return false;
            const d = s.data() || {};
            if (d.status !== 'active') return false;
            if (d.visibility === 'private' && d.author_id !== user.uid) return false;
            return true;
          })
          .map((s: any) => {
            const d = s.data() || {};
            return {
              id: s.id,
              title: String(d.title || 'Untitled post'),
              summary: String(d.summary || ''),
              gs_tag: String(d.gs_tag || 'GS2'),
              author_handle: String(d.author_handle || ''),
              upvote_count: Number(d.upvote_count || 0),
              comment_count: Number(d.comment_count || 0),
              view_count: Number(d.view_count || 0),
              created_at: String(d.created_at || ''),
              created_at_ms: Number(d.created_at_ms || 0),
            };
          })
          .sort((a: { created_at_ms: number }, b: { created_at_ms: number }) => b.created_at_ms - a.created_at_ms);
      }

      return NextResponse.json({
        success: true,
        counts: { ...counts, like_count: likes.length },
        likes,
      });
    }

    if (type === 'replies') {
      const commentsSnap = await adminDb
        .collection('community_comments')
        .where('author_id', '==', user.uid)
        .where('status', '==', 'active')
        .limit(100)
        .get();

      const rawComments: Array<{
        id: string;
        post_id: string;
        body: string;
        upvote_count: number;
        parent_id: string | null;
        created_at: string;
        created_at_ms: number;
      }> = commentsSnap.docs.map((d: any) => {
        const data = d.data() || {};
        return {
          id: d.id,
          post_id: String(data.post_id || ''),
          body: String(data.body || ''),
          upvote_count: Number(data.upvote_count || 0),
          parent_id: data.parent_id ? String(data.parent_id) : null,
          created_at: String(data.created_at || ''),
          created_at_ms: Number(data.created_at_ms || 0),
        };
      });

      const postIds = Array.from(
        new Set(rawComments.map((c) => c.post_id).filter((id) => isValidFirestoreId(id)))
      ).slice(0, 100);
      const postMap = new Map<string, { title: string; visible: boolean }>();
      if (postIds.length > 0) {
        const snaps = await adminDb.getAll(
          ...postIds.map((id) => adminDb!.collection('community_posts').doc(id))
        );
        for (const s of snaps) {
          if (!s.exists) continue;
          const d = s.data() || {};
          const visible =
            d.status === 'active' && (d.visibility !== 'private' || d.author_id === user.uid);
          postMap.set(s.id, { title: String(d.title || 'Community post'), visible });
        }
      }

      const replies = rawComments
        .filter((c) => postMap.get(c.post_id)?.visible)
        .map((c) => ({
          ...c,
          post_title: postMap.get(c.post_id)?.title || 'Community post',
        }))
        .sort((a, b) => b.created_at_ms - a.created_at_ms);

      return NextResponse.json({
        success: true,
        counts: { ...counts, reply_count: replies.length },
        replies,
      });
    }

    return NextResponse.json({ error: 'Invalid type parameter.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load profile connections.' },
      { status: err?.status || 500 }
    );
  }
}
