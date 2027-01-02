import { NextRequest, NextResponse } from 'next/server';
import { getCommunitySettings } from '@/lib/community/admin-audit';
import { getOptionalCommunityUser, isModerator } from '@/lib/community/server-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const [settings, viewer] = await Promise.all([
      getCommunitySettings(),
      getOptionalCommunityUser(req),
    ]);

    const { updated_by: _omitUpdatedBy, ...publicSettings } = settings;

    return NextResponse.json({
      success: true,
      settings: publicSettings,
      viewer_suspended: Boolean(viewer?.profile?.is_suspended),
      viewer_suspended_reason: viewer?.profile?.is_suspended
        ? String(viewer.profile.suspended_reason || '')
        : '',
      viewer_is_moderator: isModerator(viewer),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.status ? err.message : 'Failed to load community settings.' },
      { status: err?.status || 500 }
    );
  }
}
