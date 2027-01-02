import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { requireCommunityUser } from '@/lib/community/server-auth';

export const dynamic = 'force-dynamic';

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
    const rawLimit = Number(req.nextUrl.searchParams.get('limit') || 200);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 500) : 200;

    const snap = await adminDb
      .collection('community_posts')
      .orderBy('created_at_ms', 'desc')
      .limit(limit)
      .get();

    const allPosts = snap.docs.map((doc: any) => {
      const d = doc.data() || {};
      return {
        id: doc.id,
        title: String(d.title || 'Untitled post'),
        summary: String(d.summary || ''),
        author_id: String(d.author_id || ''),
        author_handle: String(d.author_handle || ''),
        channel_name: d.channel_name ? String(d.channel_name) : null,
        channel_slug: d.channel_slug ? String(d.channel_slug) : null,
        gs_tag: String(d.gs_tag || 'GS2'),
        status: String(d.status || 'active'),
        visibility: d.visibility === 'private' ? 'private' : 'public',
        is_pinned: Boolean(d.is_pinned),
        cover_image_url: d.cover_image_url ? String(d.cover_image_url) : null,
        cover_type: d.cover_type === 'user_upload' ? 'user_upload' : 'preset',
        view_count: Number(d.view_count || 0),
        upvote_count: Number(d.upvote_count || 0),
        comment_count: Number(d.comment_count || 0),
        restack_count: Number(d.restack_count || 0),
        created_at: String(d.created_at || ''),
        created_at_ms: Number(d.created_at_ms || 0),
      };
    });

    const stats = {
      total: allPosts.length,
      active: allPosts.filter((p: any) => p.status === 'active').length,
      draft: allPosts.filter((p: any) => p.status === 'draft').length,
      flagged: allPosts.filter((p: any) => p.status === 'flagged').length,
      removed: allPosts.filter((p: any) => p.status === 'removed').length,
    };

    const posts = allPosts.filter((p: any) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.author_handle.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.channel_name || '').toLowerCase().includes(q)
      );
    });

    return NextResponse.json({ success: true, stats, posts });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load community posts.' },
      { status: err?.status || 500 }
    );
  }
}
