import { createHash } from 'node:crypto';
// Re-encode validated images before any bytes enter the public bucket.
import sharp from 'sharp';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';

export const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
});


export const publicUrl = (key: string) => env.R2_PUBLIC_BASE_URL.replace(/\/$/,'') + '/' + key;

export async function cleanImage(bytes: Buffer, type: string, longest = 2560) {
  try {
    const input = sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'warning' });
    const meta = await input.metadata();
    const format = meta.format === 'heif' && meta.compression === 'av1' ? 'avif' : meta.format;
    if (!format || !['jpeg','png','webp','avif'].includes(format) || type !== 'image/' + format || (meta.pages ?? 1) !== 1) throw Error();
    // Sharp drops EXIF, GPS, comments and embedded thumbnails unless explicitly retained.
    return await input.rotate().resize(longest,longest,{fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer();
  } catch {
    throw Object.assign(new Error('Neveljavna fotografija.'), { statusCode:400 });
  }
}

export async function storeImage(key: string, bytes: Buffer, type: string) {
  const Body = await cleanImage(bytes,type);
  if (key.startsWith('listings/')) {
    const digest = createHash('sha256').update(Body).digest('hex');
    key = key.replace('.webp','-' + digest + '.webp');
  }
  await r2.send(new PutObjectCommand({Bucket: env.R2_BUCKET, Key:key, Body, ContentType:'image/webp'}));
  return { key, publicUrl: publicUrl(key) };
}

export async function deleteImage(key: string) {
  await r2.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
}
