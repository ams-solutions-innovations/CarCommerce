// Explicit opt-in integration check against the isolated CarCommerce dev project.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3';

if (process.env.SUPABASE_URL !== 'https://gakuvazmltztpevmbmih.supabase.co' || process.env.R2_BUCKET !== 'carcommerce-images-dev') {
  throw new Error('This test is restricted to CarCommerce dev Supabase and R2.');
}
const { buildApp } = await import('../dist/app.js');
const { r2 } = await import('../dist/lib/r2.js');
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const publicClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const ids = [], keys = [];
let app;
async function createFixture() {
  const password = `${randomUUID()}Aa1!`;
  const created = await admin.auth.admin.createUser({ email: `delete-check-${randomUUID()}@example.invalid`, password, email_confirm: true });
  if (created.error) throw created.error;
  const user = created.data.user; ids.push(user.id);
  const key = `listings/${user.id}/${randomUUID()}.webp`; keys.push(key);
  await r2.send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, Body: 'account-delete-test' }));
  const row = await admin.from('listings').insert({ owner_id: user.id, platform: 'avto', title: 'Temporary deletion check', images: [`${process.env.R2_PUBLIC_BASE_URL}/${key}`] }).select('id').single();
  if (row.error) throw row.error;
  const business = await admin.from('businesses').insert({ owner_id: user.id, platform: 'avto', name: 'Temporary business' }).select('id').single();
  if (business.error) throw business.error;
  const extraKeys = [`avatars/${user.id}/${randomUUID()}.webp`, `listings/${row.data.id}/${randomUUID()}.webp`, `businesss/${business.data.id}/${randomUUID()}.webp`];
  for (const extraKey of extraKeys) {
    keys.push(extraKey);
    await r2.send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: extraKey, Body: 'account-delete-test' }));
  }
  return { user, password, key, extraKeys, business: business.data.id, listing: row.data.id };
}
try {
  const target = await createFixture(), other = await createFixture();
  const lead = await admin.from('leads').insert({ provider_id: other.user.id, from_user: target.user.id, data: { name: 'Temporary deletion check', contactEmail: target.user.email } }).select('id').single();
  if (lead.error) throw lead.error;
  const booking = await admin.from('bookings').insert({ provider_id: other.user.id, customer_id: target.user.id, data: { customerEmail: target.user.email }, notes: 'Temporary deletion check' }).select('id').single();
  if (booking.error) throw booking.error;
  const login = await publicClient.auth.signInWithPassword({ email: target.user.email, password: target.password });
  if (login.error) throw login.error;
  const claims = JSON.parse(Buffer.from(login.data.session.access_token.split('.')[1], 'base64url').toString());
  const recent = await admin.rpc('carcommerce_recent_session', { p_user_id: target.user.id, p_session_id: claims.session_id });
  if (recent.error) throw recent.error;
  assert.equal(recent.data, true);
  const otherSession = await admin.rpc('carcommerce_recent_session', { p_user_id: other.user.id, p_session_id: claims.session_id });
  if (otherSession.error) throw otherSession.error;
  assert.equal(otherSession.data, false);
  const unauthorizedRpc = await publicClient.rpc('carcommerce_recent_session', { p_user_id: target.user.id, p_session_id: claims.session_id });
  assert.ok(unauthorizedRpc.error, 'authenticated users cannot call the service-only function');
  const unauthorizedDeleteRpc = await publicClient.rpc('carcommerce_delete_account', { p_user_id: other.user.id, p_session_id: claims.session_id });
  assert.ok(unauthorizedDeleteRpc.error, 'authenticated users cannot invoke the privileged deletion function');
  app = await buildApp();
  const anonymous = await app.inject({ method: 'DELETE', url: '/api/account' });
  assert.equal(anonymous.statusCode, 401);
  const auction = await admin.from('auctions').insert({ seller_id: target.user.id, listing_id: target.listing, platform: 'avto', starting_bid: 10, current_bid: 10, ends_at: new Date(Date.now() + 86400000).toISOString() }).select('id').single();
  if (auction.error) throw auction.error;
  const blocked = await app.inject({ method: 'DELETE', url: '/api/account', headers: { authorization: `Bearer ${login.data.session.access_token}` } });
  assert.equal(blocked.statusCode, 409, blocked.body);
  const retained = await admin.from('auctions').select('id').eq('id', auction.data.id);
  if (retained.error) throw retained.error;
  assert.equal(retained.data.length, 1);
  await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: target.key }));
  const removedAuction = await admin.from('auctions').delete().eq('id', auction.data.id);
  if (removedAuction.error) throw removedAuction.error;
  // An upstream failure must not silently erase the still-active user's images.
  const { supabaseAdmin } = await import('../dist/lib/supabase.js');
  const originalRpc = supabaseAdmin.rpc.bind(supabaseAdmin);
  supabaseAdmin.rpc = (name, args, options) => name === 'carcommerce_delete_account' ? Promise.resolve({ data: null, error: new Error('injected failure') }) : originalRpc(name, args, options);
  try {
    const failed = await app.inject({ method: 'DELETE', url: '/api/account', headers: { authorization: `Bearer ${login.data.session.access_token}` } });
    assert.notEqual(failed.statusCode, 204);
    await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: target.key }));
  } finally {
    supabaseAdmin.rpc = originalRpc;
  }
  // An R2 outage after account deletion should leave a durable job for retry.
  const originalSend = r2.send.bind(r2);
  let injectStorageFailure = true;
  r2.send = (...args) => {
    if (injectStorageFailure && args[0] instanceof DeleteObjectsCommand) {
      injectStorageFailure = false;
      return Promise.reject(new Error('injected R2 outage'));
    }
    return originalSend(...args);
  };
  let response;
  try {
    response = await app.inject({ method: 'DELETE', url: '/api/account', headers: { authorization: `Bearer ${login.data.session.access_token}` } });
  } finally { r2.send = originalSend; }
  assert.equal(response.statusCode, 204, response.body);
  assert.equal(injectStorageFailure, false, 'cleanup reached the injected failure');
  await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: target.key }));
  await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: `account-deletion-queue/${target.user.id}.json` }));
  const { processAccountCleanup } = await import('../dist/lib/accountCleanup.js');
  await processAccountCleanup(target.user.id);
  const deletedUser = await admin.auth.admin.getUserById(target.user.id);
  assert.equal(deletedUser.data.user, null);
  const listing = await admin.from('listings').select('id').eq('id', target.listing);
  if (listing.error) throw listing.error;
  assert.equal(listing.data.length, 0);
  const business = await admin.from('businesses').select('id').eq('id', target.business);
  if (business.error) throw business.error;
  assert.equal(business.data.length, 0);
  const remainingLead = await admin.from('leads').select('id').eq('id', lead.data.id);
  if (remainingLead.error) throw remainingLead.error;
  assert.equal(remainingLead.data.length, 0);
  const remainingBooking = await admin.from('bookings').select('id').eq('id', booking.data.id);
  if (remainingBooking.error) throw remainingBooking.error;
  assert.equal(remainingBooking.data.length, 0);
  for (const key of [target.key, ...target.extraKeys]) {
    await assert.rejects(() => r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key })), e => e.$metadata?.httpStatusCode === 404);
  }
  const otherUser = await admin.auth.admin.getUserById(other.user.id);
  assert.equal(otherUser.data.user?.id, other.user.id);
  const otherListing = await admin.from('listings').select('id').eq('id', other.listing);
  if (otherListing.error) throw otherListing.error;
  assert.equal(otherListing.data.length, 1);
  await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: other.key }));
  for (const key of other.extraKeys) await r2.send(new HeadObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
  console.log('Passed: authorization, fresh session, failed account deletion, R2 retry, account/listing/image removal and unrelated-user isolation.');
} finally {
  if (app) await app.close();
  for (const id of ids) {
    await admin.from('leads').delete().eq('from_user', id);
    await admin.from('bookings').delete().eq('customer_id', id);
  }
  for (const key of keys) await r2.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
  for (const id of ids) await r2.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: `account-deletion-queue/${id}.json` }));
  for (const id of ids) await admin.auth.admin.deleteUser(id);
}
