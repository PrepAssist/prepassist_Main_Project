import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { randomUUID } from 'crypto';
import { adminStorage } from '@/lib/firebase-admin';
import { assertCommunityWriteAllowed } from '@/lib/community/admin-audit';
import { requireCommunityUser } from '@/lib/community/server-auth';
import { detectImageMimeFromMagicBytes } from '@/lib/community/moderation';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_DIMENSION = 1600;

export async function POST(req: NextRequest) {
  try {
    const user = await requireCommunityUser(req);
    await assertCommunityWriteAllowed(user);
    if (user.profile.is_muted) {
      return NextResponse.json(
        { error: 'Your account is temporarily muted from uploading media.' },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const rightsConfirmed = formData.get('rights_confirmed') === 'true';
    if (!rightsConfirmed) {
      return NextResponse.json(
        { error: 'Please confirm you own rights to this diagram/image and it is not a copyrighted newspaper photo.' },
        { status: 400 }
      );
    }

    const file = formData.get('image');
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'No cover image provided.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: 'Cover image must be 4 MB or smaller.' },
        { status: 400 }
      );
    }

    if (!adminStorage) {
      return NextResponse.json({ error: 'Cloud storage is not initialized.' }, { status: 500 });
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectImageMimeFromMagicBytes(rawBuffer);
    if (!detectedMime) {
      return NextResponse.json(
        { error: 'Invalid image file. Only valid PNG, JPG, or WEBP images are allowed.' },
        { status: 400 }
      );
    }

    // Re-encode via sharp to strip ALL EXIF, IPTC, XMP, GPS, ICC, and copyright metadata chunks.
    const cleanWebpBuffer = await sharp(rawBuffer, { limitInputPixels: 25_000_000 })
      .rotate()
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();

    const fileName = `community_covers/${user.uid}/${Date.now()}_${randomUUID().slice(0, 8)}.webp`;
    const bucket = adminStorage.bucket();
    const fileRef = bucket.file(fileName);
    const downloadToken = randomUUID();

    await fileRef.save(cleanWebpBuffer, {
      metadata: {
        contentType: 'image/webp',
        cacheControl: 'public, max-age=31536000',
        metadata: {
          firebaseStorageDownloadTokens: downloadToken,
          uploadedBy: user.uid,
          coverType: 'user_upload',
        },
      },
    });

    const bucketName = bucket.name;
    const encodedPath = encodeURIComponent(fileName);
    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodedPath}?alt=media&token=${downloadToken}`;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      cover_type: 'user_upload',
      metadata_stripped: true,
    });
  } catch (err: any) {
    const status = err?.status || 500;
    console.error('[community/upload-cover] Error:', err?.message || err);
    return NextResponse.json(
      { error: status >= 500 ? 'Failed to process cover image.' : err?.message || 'Upload failed.' },
      { status }
    );
  }
}
