// The files of a listing in the public bucket: storing the images of its 3D
// view and removing what no listing of the seller uses any more.
import { createHash } from 'node:crypto';
import { DeleteObjectsCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { cleanImage, publicUrl, r2 } from './r2.js';
import { supabaseAdmin } from './supabase.js';

// Twice as wide as it is high; photos are limited to 2560.
const PANORAMA_WIDTH = 4096;

/** The name comes from the content, so an upload repeated after a lost answer leaves no copy behind. */
export async function store3dImage(uid: string, bytes: Buffer, type: string) {
  const Body = await cleanImage(bytes, type, PANORAMA_WIDTH);
  const key = `listings/${uid}/3d/${createHash('sha256').update(Body).digest('hex')}.webp`;
  await r2.send(new PutObjectCommand({ Bucket: env.R2_BUCKET, Key: key, Body, ContentType: 'image/webp' }));
  return publicUrl(key);
}

/** The key of a file that the seller uploaded for a listing, null for any other address. */
export function sellerFile(url: unknown, uid: string) {
  const base = publicUrl(`listings/${uid}/`);
  if (typeof url !== 'string' || !url.startsWith(base)) return null;
  const name = url.slice(base.length);
  return /^(?:3d\/)?[0-9a-f-]{1,128}\.webp$/.test(name) ? `listings/${uid}/${name}` : null;
}

export const is3dFile = (url: string, uid: string) => /\/3d\/[0-9a-f]{64}\.webp$/.test(sellerFile(url, uid) ?? '');

type View3d = { exterior?: { frames?: unknown } | null; interior?: { url?: unknown } | null } | null | undefined;

export function urlsOf3d(view: View3d): unknown[] {
  const frames = view?.exterior?.frames;
  return [...(Array.isArray(frames) ? frames : []), view?.interior?.url];
}

export function urlsOfPhotos(row: Record<string, any>): unknown[] {
  return [row.images, row.data?.images?.exterior, row.data?.images?.interior].flatMap(list => Array.isArray(list) ? list : []);
}

/** Deletes the given files of the seller, except those that a listing still shows. */
export async function removeUnusedFiles(uid: string, urls: unknown[]) {
  const unused = new Set(urls.flatMap(url => sellerFile(url, uid) ?? []));
  const PAGE = 500;
  for (let from = 0; unused.size > 0; from += PAGE) {
    const { data, error } = await supabaseAdmin.from('listings')
      .select('id, images, sorted:data->images, listing_3d(exterior, interior)')
      .eq('owner_id', uid).order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data as Record<string, any>[]) {
      const shown = [...urlsOfPhotos({ images: row.images, data: { images: row.sorted } }), ...urlsOf3d(row.listing_3d)];
      for (const url of shown) {
        unused.delete(sellerFile(url, uid) ?? '');
      }
    }
    if (data.length < PAGE) break;
  }
  if (!unused.size) return;
  // One request deletes up to 1000 files; a listing has fewer than 100.
  const result = await r2.send(new DeleteObjectsCommand({ Bucket: env.R2_BUCKET, Delete: { Objects: [...unused].slice(0, 1000).map(Key => ({ Key })) } }));
  if (result.Errors?.length) throw new Error('Image deletion failed');
}
