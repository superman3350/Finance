import { S3Client } from '@aws-sdk/client-s3';

let client: S3Client | undefined;

export function getMediaStorage() {
  const bucket = process.env.S3_BUCKET;
  const region = process.env.S3_REGION || 'us-east-1';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL?.replace(/\/+$/, '');
  const endpoint = process.env.S3_ENDPOINT;

  if (!bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    throw new Error(
      'S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_PUBLIC_BASE_URL are required.',
    );
  }
  const parsedUrl = new URL(publicBaseUrl);
  if (
    parsedUrl.protocol !== 'https:' &&
    !(parsedUrl.protocol === 'http:' && process.env.NODE_ENV !== 'production')
  ) {
    throw new Error('S3_PUBLIC_BASE_URL must use HTTPS in production.');
  }
  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash) {
    throw new Error('S3_PUBLIC_BASE_URL must not contain credentials, query parameters or a fragment.');
  }

  if (!client) {
    client = new S3Client({
      region,
      endpoint,
      forcePathStyle: Boolean(endpoint),
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  return { client, bucket, publicBaseUrl };
}

export function publicMediaUrl(publicBaseUrl: string, key: string) {
  const base = new URL(`${publicBaseUrl}/`);
  const path = key.split('/').map(encodeURIComponent).join('/');
  base.pathname = `${base.pathname.replace(/\/+$/, '')}/${path}`;
  return base.toString();
}

export function getMediaExtension(contentType: string) {
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'application/pdf': 'pdf',
  };
  return extensions[contentType];
}

export function hasValidMediaSignature(contentType: string, bytes: Uint8Array) {
  const startsWith = (...signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);
  const asciiAt = (offset: number, value: string) =>
    [...value].every((character, index) => bytes[offset + index] === character.charCodeAt(0));

  switch (contentType) {
    case 'image/jpeg':
      return startsWith(0xff, 0xd8, 0xff);
    case 'image/png':
      return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/webp':
      return asciiAt(0, 'RIFF') && asciiAt(8, 'WEBP');
    case 'image/gif':
      return asciiAt(0, 'GIF87a') || asciiAt(0, 'GIF89a');
    case 'image/avif':
      return asciiAt(4, 'ftyp') && (asciiAt(8, 'avif') || asciiAt(8, 'avis'));
    case 'video/mp4':
      return asciiAt(4, 'ftyp');
    case 'video/webm':
      return startsWith(0x1a, 0x45, 0xdf, 0xa3);
    case 'application/pdf':
      return asciiAt(0, '%PDF-');
    default:
      return false;
  }
}
