import { DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { r2 } from './r2.js';
import { supabaseAdmin } from './supabase.js';
import { removeListingFromIndex } from './typesense.js';

const queuePrefix = 'account-deletion-queue/';
const bucket = env.R2_BUCKET;
const graceMs = 6 * 60 * 1000; // Upload URLs can remain valid for five minutes.
type Job = { uid: string; prefixes: string[]; listingIds: string[]; createdAt: number };

export async function queueAccountCleanup(job: Job) {
  await r2.send(new PutObjectCommand({ Bucket: bucket, Key: `${queuePrefix}${job.uid}.json`, Body: JSON.stringify(job), ContentType: 'application/json' }));
}

async function erasePrefix(prefix: string) {
  // Restart from the beginning after every batch: deleting while paginating can
  // otherwise skip keys on S3-compatible stores.
  for (;;) {
    const page = await r2.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, MaxKeys: 1000 }));
    const objects = (page.Contents ?? []).flatMap(item => item.Key ? [{ Key: item.Key }] : []);
    if (!objects.length) return;
    const result = await r2.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects } }));
    if (result.Errors?.length) throw new Error('Image deletion failed');
  }
}

export async function processAccountCleanup(uid: string) {
  const key = `${queuePrefix}${uid}.json`;
  const response = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const job = JSON.parse(await response.Body!.transformToString()) as Job;
  if (job.uid !== uid || !/^[0-9a-f-]{36}$/i.test(uid) || !Array.isArray(job.prefixes) || !Array.isArray(job.listingIds)) throw new Error('Invalid cleanup job');
  // A transient Auth failure must never be treated as evidence of deletion.
  const result = await supabaseAdmin.auth.admin.getUserById(uid);
  if (result.data?.user) return;
  if (!result.error || result.error.status !== 404) throw result.error ?? new Error('Cannot verify account deletion');
  for (const prefix of job.prefixes) {
    if (!/^(listings|avatars|businesss)\/[0-9a-f-]{36}\/$/i.test(prefix)) throw new Error('Invalid cleanup prefix');
    await erasePrefix(prefix);
  }
  for (const id of job.listingIds) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid listing id');
    await removeListingFromIndex(id);
  }
  // Keep the job until outstanding upload URLs have expired, then sweep again.
  if (Date.now() - job.createdAt >= graceMs) await r2.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function retryAccountCleanups() {
  let token: string | undefined;
  do {
    const page = await r2.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: queuePrefix, ContinuationToken: token }));
    for (const item of page.Contents ?? []) {
      const match = item.Key?.match(/^account-deletion-queue\/([0-9a-f-]{36})\.json$/i);
      if (match?.[1]) {
        try { await processAccountCleanup(match[1]); }
        catch (error) { console.error('Account cleanup retry failed', error); }
      }
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}
