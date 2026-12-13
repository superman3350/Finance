import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getFirmUser, hasFirmRole, isSameOriginRequest } from '@/app/lib/admin-auth';
import { siteContentSchema } from '@/app/lib/cms-content';
import { ensureCmsSchema, getCmsDatabase } from '@/app/lib/cms-db';
import { readLimitedBytes, RequestBodyTooLargeError } from '@/app/lib/request-body';
import {
  getMediaExtension,
  getMediaStorage,
  hasValidMediaSignature,
  publicMediaUrl,
} from '@/app/lib/media-storage';

export const runtime = 'nodejs';
export const maxDuration = 30;

const MAX_FILE_SIZE = 10 * 1024 * 1024;
type MediaRecord = {
  id: string;
  public_url: string;
  filename: string;
  content_type: string;
  size_bytes: string;
  created_at: Date;
};

const allowedTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'application/pdf',
]);

export async function GET(request: Request) {
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can view website media.' }, { status: user ? 403 : 401 });
    }
  } catch (error) {
    console.error('Firm access check failed for CMS media:', error);
    return NextResponse.json({ error: 'Firm access is temporarily unavailable.' }, { status: 503 });
  }

  try {
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const media = await sql<MediaRecord[]>`
      SELECT id, public_url, filename, content_type, size_bytes::text AS size_bytes, created_at
      FROM cms_media
      ORDER BY created_at DESC
      LIMIT 200
    `;
    return NextResponse.json(media, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to load CMS media:', error);
    return NextResponse.json({ error: 'Media library is temporarily unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can upload website media.' }, { status: user ? 403 : 401 });
    }
  } catch (error) {
    console.error('Firm access check failed for media upload:', error);
    return NextResponse.json({ error: 'Firm access is temporarily unavailable.' }, { status: 503 });
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > MAX_FILE_SIZE + 100_000) {
    return NextResponse.json({ error: 'Media files must be 10 MB or smaller.' }, { status: 413 });
  }

  let limitedBody: Uint8Array;
  try {
    limitedBody = await readLimitedBytes(request, MAX_FILE_SIZE + 100_000);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: 'Media files must be 10 MB or smaller.' }, { status: 413 });
    }
    return NextResponse.json({ error: 'Choose a valid media file to upload.' }, { status: 400 });
  }

  let formData: FormData;
  try {
    const formRequest = new Request(request.url, {
      method: 'POST',
      headers: request.headers,
      body: limitedBody,
    });
    formData = await formRequest.formData();
  } catch {
    return NextResponse.json({ error: 'Choose a valid media file to upload.' }, { status: 400 });
  }
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'Choose a media file to upload.' }, { status: 400 });
  }
  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: 'Media files must be 10 MB or smaller.' }, { status: 413 });
  }

  const contentType = file.type.toLowerCase();
  const extension = getMediaExtension(contentType);
  if (!extension || !allowedTypes.has(contentType)) {
    return NextResponse.json(
      { error: 'Supported files: JPG, PNG, WebP, GIF, AVIF, MP4, WebM and PDF.' },
      { status: 415 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasValidMediaSignature(contentType, bytes)) {
    return NextResponse.json({ error: 'The file contents do not match the selected media type.' }, { status: 415 });
  }

  const safeFilename = file.name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(-120);
  const filename = safeFilename || `upload.${extension}`;
  const objectKey = `site-media/${randomUUID()}.${extension}`;

  try {
    const storage = getMediaStorage();
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const publicUrl = publicMediaUrl(storage.publicBaseUrl, objectKey);
    await storage.client.send(
      new PutObjectCommand({
        Bucket: storage.bucket,
        Key: objectKey,
        Body: bytes,
        ContentLength: bytes.byteLength,
        ContentType: contentType,
        ContentDisposition: `${contentType === 'application/pdf' ? 'attachment' : 'inline'}; filename="${filename}"`,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    let media: MediaRecord;
    try {
      const [storedMedia] = await sql<MediaRecord[]>`
        INSERT INTO cms_media (object_key, public_url, filename, content_type, size_bytes)
        VALUES (${objectKey}, ${publicUrl}, ${filename}, ${contentType}, ${bytes.byteLength})
        RETURNING id, public_url, filename, content_type, size_bytes::text AS size_bytes, created_at
      `;
      if (!storedMedia) throw new Error('The media upload could not be recorded.');
      media = storedMedia;
    } catch (error) {
      try {
        await storage.client.send(
          new DeleteObjectCommand({ Bucket: storage.bucket, Key: objectKey }),
        );
      } catch (cleanupError) {
        console.error('Failed to remove an unregistered media upload:', cleanupError);
      }
      throw error;
    }
    return NextResponse.json(media, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to store CMS media:', error);
    return NextResponse.json({ error: 'The media file could not be uploaded.' }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  }
  try {
    const user = await getFirmUser(request);
    if (!hasFirmRole(user, ['owner', 'admin'])) {
      return NextResponse.json({ error: 'Only the Owner or Admin can delete website media.' }, { status: user ? 403 : 401 });
    }
  } catch (error) {
    console.error('Firm access check failed for media deletion:', error);
    return NextResponse.json({ error: 'Firm access is temporarily unavailable.' }, { status: 503 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'A media identifier is required.' }, { status: 400 });
  }
  if (
    typeof input !== 'object' ||
    input === null ||
    !('id' in input) ||
    typeof input.id !== 'string' ||
    !z.string().uuid().safeParse(input.id).success
  ) {
    return NextResponse.json({ error: 'A media identifier is required.' }, { status: 400 });
  }

  try {
    const sql = getCmsDatabase();
    await ensureCmsSchema(sql);
    const [media] = await sql<{ id: string; object_key: string; public_url: string }[]>`
      SELECT id, object_key, public_url FROM cms_media WHERE id = ${input.id}
    `;
    if (!media) return NextResponse.json({ error: 'Media item not found.' }, { status: 404 });

    const [contentRow] = await sql<{ document: unknown }[]>`
      SELECT document FROM cms_site_content WHERE id = 1
    `;
    if (contentRow) {
      const content = siteContentSchema.safeParse(contentRow.document);
      if (!content.success) {
        return NextResponse.json({ error: 'Site content is invalid; media cannot be safely removed.' }, { status: 503 });
      }
      if ([content.data.hero.imageUrl, content.data.about.imageUrl].includes(media.public_url)) {
        return NextResponse.json(
          { error: 'This image is currently in use on the homepage. Replace it before deleting the media.' },
          { status: 409 },
        );
      }
    }

    const storage = getMediaStorage();
    await storage.client.send(
      new DeleteObjectCommand({ Bucket: storage.bucket, Key: media.object_key }),
    );
    await sql`DELETE FROM cms_media WHERE id = ${media.id}`;
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete CMS media:', error);
    return NextResponse.json({ error: 'The media file could not be deleted.' }, { status: 503 });
  }
}
