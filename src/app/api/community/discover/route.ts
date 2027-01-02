import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { getOptionalCommunityUser } from '@/lib/community/server-auth';
import type { CommunityPost, CommunityProfile } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    if (!adminDb) {
      return NextResponse.json({ error: 'Database not initialized.' }, { status: 500 });
    }
    const viewer = await getOptionalCommunityUser(req);

    const [postsSnap, profilesSnap, channelsSnap] = await Promise.all([
      adminDb
        .collection('community_posts')
        .where('status', '==', 'active')
        .orderBy('created_at_ms', 'desc')
        .limit(200)
        .get()
        .catch(() =>
          adminDb.collection('community_posts').where('status', '==', 'active').limit(200).get()
        ),
      adminDb.collection('community_profiles').limit(100).get(),
      adminDb
        .collection('community_channels')
        .where('status', '==', 'active')
        .orderBy('subscriber_count', 'desc')
        .limit(50)
        .get()
        .catch(() =>
          adminDb.collection('community_channels').where('status', '==', 'active').limit(50).get()
        ),
    ]);

    const activePosts = (postsSnap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    })) as CommunityPost[]).filter((p) => p.visibility !== 'private');

    // Trending: sort by weighted engagement (upvotes + comments*2 + restacks*2)
    const trending = [...activePosts]
      .sort((a, b) => {
        const scoreA = (a.upvote_count || 0) + (a.comment_count || 0) * 2 + (a.restack_count || 0) * 2;
        const scoreB = (b.upvote_count || 0) + (b.comment_count || 0) * 2 + (b.restack_count || 0) * 2;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return b.created_at_ms - a.created_at_ms;
      })
      .slice(0, 4)
      .map((p) => ({
        id: p.id,
        title: p.title,
        gs_tag: p.gs_tag,
        author_handle: p.author_handle,
        upvote_count: p.upvote_count || 0,
        comment_count: p.comment_count || 0,
      }));

    // Count active posts per author
    const authorPostCounts = new Map<string, number>();
    for (const p of activePosts) {
      authorPostCounts.set(p.author_id, (authorPostCounts.get(p.author_id) || 0) + 1);
    }

    let followingSet = new Set<string>();
    let subscribedChannelSet = new Set<string>();
    let bookmarkCount = 0;
    if (viewer) {
      const [followSnap, bmSnap, chSubSnap] = await Promise.all([
        adminDb.collection('community_follows').where('follower_id', '==', viewer.uid).limit(200).get(),
        adminDb.collection('community_bookmarks').where('user_id', '==', viewer.uid).limit(200).get(),
        adminDb
          .collection('community_channel_subscriptions')
          .where('user_id', '==', viewer.uid)
          .limit(200)
          .get(),
      ]);
      followingSet = new Set(followSnap.docs.map((d: any) => d.data().following_id));
      subscribedChannelSet = new Set(chSubSnap.docs.map((d: any) => d.data().channel_id));
      const publicActiveIds = new Set(activePosts.map((p) => p.id));
      bookmarkCount = bmSnap.docs.filter((d: any) => publicActiveIds.has(d.data().post_id)).length;
    }

    const allEligibleWriters: CommunityProfile[] = profilesSnap.docs
      .map((d: any) => {
        const data = d.data() as CommunityProfile;
        return {
          user_id: d.id,
          handle: data.handle,
          bio: data.bio || '',
          target_year: Number(data.target_year) || 2027,
          optional_subject: data.optional_subject || '',
          role: data.role || 'student',
          is_muted: Boolean(data.is_muted),
          is_suspended: Boolean(data.is_suspended),
          follower_count: Number(data.follower_count || 0),
          following_count: Number(data.following_count || 0),
          post_count: authorPostCounts.get(d.id) ?? Number(data.post_count || 0),
          created_at: data.created_at || '',
          updated_at: data.updated_at || '',
          viewer_is_following: followingSet.has(d.id),
        };
      })
      .filter(
        (w: CommunityProfile) =>
          w.handle &&
          !w.is_muted &&
          !w.is_suspended &&
          w.role !== 'admin' &&
          w.user_id !== viewer?.uid
      )
      .sort((a: CommunityProfile, b: CommunityProfile) => {
        if ((b.post_count || 0) !== (a.post_count || 0)) {
          return (b.post_count || 0) - (a.post_count || 0);
        }
        return (b.follower_count || 0) - (a.follower_count || 0);
      });

    // Split strictly so followed users appear in "Following" and never repeat in "Recommended for you"
    const following = allEligibleWriters.filter((w) => w.viewer_is_following).slice(0, 6);
    const writers = allEligibleWriters.filter((w) => !w.viewer_is_following).slice(0, 5);

    const channels = channelsSnap.docs
      .map((d: any) => {
        const c = d.data();
        return {
          id: d.id,
          slug: c.slug,
          name: c.name,
          tagline: c.tagline || '',
          logo_url: c.avatar_url || c.logo_url || null,
          owner_id: c.owner_id,
          owner_handle: c.owner_handle,
          subscriber_count: Number(c.subscriber_count || 0),
          post_count: Number(c.post_count || 0),
          viewer_is_subscribed: subscribedChannelSet.has(d.id),
          viewer_is_owner: Boolean(viewer && c.owner_id === viewer.uid),
        };
      })
      .filter((c: any) => c.slug && c.name)
      .sort((a: any, b: any) => {
        if (b.subscriber_count !== a.subscriber_count) {
          return b.subscriber_count - a.subscriber_count;
        }
        return b.post_count - a.post_count;
      })
      .slice(0, 5);

    return NextResponse.json({
      success: true,
      trending,
      following,
      writers,
      channels,
      bookmark_count: bookmarkCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load discovery data.' },
      { status: 500 }
    );
  }
}
