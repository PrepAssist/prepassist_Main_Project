import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { REPORT_REASONS, isValidFirestoreId, type ReportReason } from '@/lib/community/types';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user);
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from submitting reports.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const entityType =
      body?.entity_type === 'comment'
        ? 'comment'
        : body?.entity_type === 'post'
        ? 'post'
        : null;
    const entityId = String(body?.entity_id || '').trim();
    const reason = String(body?.reason || '').trim() as ReportReason;
    const details = String(body?.details || '').trim().slice(0, 600) || null;

    if (!entityType || !isValidFirestoreId(entityId)) {
      return NextResponse.json(
        { error: 'Valid entity_type and entity_id are required.' },
        { status: 400 }
      );
    }
    if (!REPORT_REASONS.includes(reason)) {
      return NextResponse.json(
        { error: 'Please select a valid report reason.' },
        { status: 400 }
      );
    }

    const collectionName = entityType === 'post' ? 'community_posts' : 'community_comments';
    const targetSnap = await adminDb.collection(collectionName).doc(entityId).get();
    if (!targetSnap.exists || targetSnap.data()?.status === 'removed' || targetSnap.data()?.status === 'draft') {
      return NextResponse.json({ error: `${entityType} not found or already removed.` }, { status: 404 });
    }

    // Block non-owner reports on private posts (or comments belonging to private posts)
    if (entityType === 'post') {
      if (targetSnap.data()?.visibility === 'private' && targetSnap.data()?.author_id !== user.uid) {
        return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
      }
    } else if (targetSnap.data()?.post_id) {
      const parentPostSnap = await adminDb.collection('community_posts').doc(targetSnap.data().post_id).get();
      if (
        parentPostSnap.exists &&
        parentPostSnap.data()?.visibility === 'private' &&
        parentPostSnap.data()?.author_id !== user.uid
      ) {
        return NextResponse.json({ error: 'Comment not found.' }, { status: 404 });
      }
    }

    // Prevent duplicate open reports from the same user on the same entity
    const existingSnap = await adminDb
      .collection('community_reports')
      .where('reporter_id', '==', user.uid)
      .where('entity_id', '==', entityId)
      .where('status', '==', 'open')
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      return NextResponse.json(
        {
          success: true,
          duplicate: true,
          message: 'You already have an open report for this item. Moderators will review it.',
        },
        { status: 200 }
      );
    }

    const postId = entityType === 'post' ? entityId : targetSnap.data()?.post_id || null;
    const reportRef = adminDb.collection('community_reports').doc();
    const report = {
      id: reportRef.id,
      reporter_id: user.uid,
      entity_type: entityType,
      entity_id: entityId,
      post_id: postId,
      reason,
      details,
      status: 'open',
      created_at: new Date().toISOString(),
    };

    await reportRef.set(report);

    return NextResponse.json(
      {
        success: true,
        report,
        message: 'Report submitted. Moderators will review it shortly.',
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to submit report.' },
      { status: err?.status || 500 }
    );
  }
}
