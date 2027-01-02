import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import { requireCommunityUser, sanitizeCommentForViewer } from '@/lib/community/server-auth';
import { detectSpamFlags } from '@/lib/community/moderation';
import { isValidFirestoreId, type CommunityComment } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user, { check: 'new_comments' });
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from commenting.' },
        { status: 403 }
      );
    }

    const { id: postId } = await context.params;
    if (!isValidFirestoreId(postId)) {
      return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const text = String(body?.body || '').trim();
    const rawParentId =
      typeof body?.parent_id === 'string' && body.parent_id.trim()
        ? body.parent_id.trim()
        : null;

    if (rawParentId && !isValidFirestoreId(rawParentId)) {
      return NextResponse.json({ error: 'Invalid parent comment ID.' }, { status: 400 });
    }

    if (text.length < 2 || text.length > 2000) {
      return NextResponse.json(
        { error: 'Comment must be between 2 and 2000 characters.' },
        { status: 400 }
      );
    }

    const postRef = adminDb.collection('community_posts').doc(postId);
    const spamFlags = detectSpamFlags(text);
    const status = spamFlags.length > 0 ? 'flagged' : 'active';
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const commentRef = adminDb.collection('community_comments').doc();

    const storedComment = await adminDb.runTransaction(async (tx: any) => {
      const postSnap = await tx.get(postRef);
      if (!postSnap.exists || postSnap.data()?.status !== 'active') {
        throw Object.assign(new Error('Post not found or unavailable for comments.'), { status: 404 });
      }
      if (postSnap.data()?.visibility === 'private' && postSnap.data()?.author_id !== user.uid) {
        throw Object.assign(new Error('Post not found.'), { status: 404 });
      }

      // Enforce 1-level reply depth
      let parentId: string | null = null;
      if (rawParentId) {
        const parentRef = adminDb.collection('community_comments').doc(rawParentId);
        const parentSnap = await tx.get(parentRef);
        if (!parentSnap.exists || parentSnap.data()?.post_id !== postId || parentSnap.data()?.status !== 'active') {
          throw Object.assign(new Error('Parent comment not found or unavailable.'), { status: 404 });
        }
        const parentData = parentSnap.data() as CommunityComment;
        parentId = parentData.parent_id ? parentData.parent_id : rawParentId;
      }

      // Strictly omit undefined/client-only fields (replies, viewer_has_upvoted) before writing to Firestore
      const docData: Omit<CommunityComment, 'replies' | 'viewer_has_upvoted'> = {
        id: commentRef.id,
        post_id: postId,
        author_id: user.uid,
        author_handle: user.profile.handle,
        author_target_year: user.profile.target_year,
        parent_id: parentId,
        body: text,
        upvote_count: 0,
        status,
        spam_flags: spamFlags,
        created_at: nowIso,
        created_at_ms: nowMs,
      };

      tx.set(commentRef, docData);
      if (status === 'active') {
        const currentCount = Number(postSnap.data()?.comment_count || 0);
        tx.update(postRef, { comment_count: currentCount + 1 });
      }
      return docData;
    });

    const responseComment: CommunityComment = {
      ...sanitizeCommentForViewer(storedComment, false),
      viewer_has_upvoted: false,
      ...(storedComment.parent_id ? {} : { replies: [] }),
    };

    return NextResponse.json(
      {
        success: true,
        comment: responseComment,
        flagged_for_review: status === 'flagged',
        message:
          status === 'flagged'
            ? 'Your comment contained a promotional/invite link and is held for review.'
            : 'Comment posted.',
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('[community/comments POST] Error:', err?.message || err);
    return NextResponse.json(
      { error: err?.message || 'Failed to post comment.' },
      { status: err?.status || 500 }
    );
  }
}
