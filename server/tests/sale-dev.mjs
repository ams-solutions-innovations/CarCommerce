// Opt-in live integration. Run from server with the development service
// environment and a dedicated, unused SALE_TEST_EMAIL plus-address you own.
// Sends two labelled questions to that mailbox. Never run on production.
import { createClient } from '@supabase/supabase-js';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUploadQueue } from '../../src/lib/uploadQueue.js';

const e = process.env;
assert.equal(e.APP_ENV, 'development');
assert.equal(e.SUPABASE_URL, 'https://gakuvazmltztpevmbmih.supabase.co');
assert.equal(e.R2_BUCKET, 'carcommerce-images-dev');
assert.ok(/^[^@]+\+[^@]+@[^@]+$/.test(e.SALE_TEST_EMAIL));
const origin = 'https://dev.carcommerce-site.pages.dev';
const client = key => createClient(e.SUPABASE_URL, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const admin = client(e.SUPABASE_SERVICE_ROLE_KEY);
const guest = client(e.SUPABASE_ANON_KEY);
const storage = new S3Client({
  region: 'auto', endpoint: 'https://' + e.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com',
  credentials: { accessKeyId: e.R2_ACCESS_KEY_ID, secretAccessKey: e.R2_SECRET_ACCESS_KEY },
});
const users = [], photos = [], listings = [];
const marker = 'CC' + crypto.randomUUID().slice(0, 8).toUpperCase();
const phone = '0000000000000';
console.log('TEST', marker);
async function ok(promise) {
  const { data, error } = await promise;
  if (error) throw Error(error.code || error.name);
  return data;
}
async function account(email) {
  const password = crypto.randomUUID() + 'Aa1!';
  const { user } = await ok(admin.auth.admin.createUser({ email, password, email_confirm: true }));
  users.push(user.id);
  const login = await api(null,'POST','auth/token?grant_type=password',{email,password});
  assert.equal(login.user.id,user.id);
  const db = client(e.SUPABASE_ANON_KEY);
  const { session } = await ok(db.auth.signInWithPassword({ email, password }));
  assert.equal(session.user.id, user.id);
  return { db, id: user.id, token: session.access_token };
}
async function api(actor, method, path, body, expected = 200) {
  const result = await fetch('https://carcommerce-dev.up.railway.app/api/' + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { origin, ...(actor && { authorization: 'Bearer ' + actor.token }),
      ...(body && { 'Content-Type': 'application/json' }) },
    body: JSON.stringify(body),
  });
  const raw = await result.text();
  if (result.status !== expected) {
    throw Object.assign(Error(method + ' ' + path + ' returned ' + result.status + ', expected ' + expected),
      { status: result.status, retryAfter: result.headers.get('retry-after') });
  }
  assert.equal(result.headers.get('access-control-allow-origin'), origin);
  return raw ? JSON.parse(raw) : null;
}
function privateFieldsAbsent(value) {
  const text = JSON.stringify(value);
  assert.ok(!text.includes(phone) && !text.includes(e.SALE_TEST_EMAIL));
}
let a, b;
try {
  a = await account(e.SALE_TEST_EMAIL);
  b = await account('buyer-' + crypto.randomUUID() + '@example.invalid');
  const bytes = readFileSync(new URL('../../public/images/brand-logos/lucid.png', import.meta.url));
  const opt = { scope: 'listing', ownerId: a.id, contentType: 'image/png', ext: 'png' };
  const upload = createUploadQueue(async file => {
    const obj = await api(a, 'POST', 'uploads/image', { ...opt, image:file.toString('base64') });
    assert.ok(obj.key.startsWith('listings/' + a.id + '/'));
    photos.push(obj.key);
    assert.ok(obj.key.endsWith('.webp'));
    assert.equal(new URL(obj.publicUrl).origin, new URL(e.R2_PUBLIC_BASE_URL).origin);
    return obj.publicUrl;
  });
  const files = Array.from({ length: 40 }, () => Buffer.from(bytes));
  const urls = [];
  for (const limit of [1, 15, 16, 40]) {
    const results = await Promise.allSettled(files.slice(urls.length, limit).map(f => upload(f, opt)));
    for (const r of results) {
      if (r.status === 'rejected') throw r.reason;
      urls.push(r.value);
    }
    assert.equal(new Set(urls).size, limit);
    console.log('Uploaded', limit);
  }
  assert.equal(await upload(files[0], opt), urls[0]);
  assert.equal(Buffer.from(await (await fetch(urls[1])).arrayBuffer()).toString('ascii',8,12),'WEBP');
  for (const platform of ['avto', 'navtika']) {
    const boat = platform === 'navtika';
    const brand = boat ? 'Bavaria' : 'Volkswagen', model = boat ? 'Cruiser 34' : 'Golf';
    const images = boat ? urls.slice(0, 1) : urls;
    const input = {
      platform, description:'Testni oglas za preverjanje varne objave in obdelave fotografij.', requestId: crypto.randomUUID(), title: 'TEST ' + marker + ' ' + brand + ' ' + model,
      brand, model, price: 25000, year: 2020, images,
      data: {
        make: brand, model, priceEur: 25000, coverIndex: boat ? 0 : 1,
        images: { exterior: images, interior: [] }, ...(boat && { lengthM: 10.1, beamM: 3.42 }),
        contact: { name: 'TEST', showPhone: boat, phone, showEmail: false, email: e.SALE_TEST_EMAIL },
        dealerDetails: { phone }, sellerPhone: phone,
      },
    };
    listings.push(input.requestId);
    const post = () => api(a, 'POST', 'listings', input, 201);
    const { id } = await post();
    assert.equal(id, input.requestId);
    assert.equal((await post()).id, id);
    const path = 'listings/' + id;
    const feed = await api(null, 'GET', 'listings?platform=' + platform);
    assert.equal(feed.items.filter(row => row.id === id).length, 1);
    privateFieldsAbsent(feed);
    const other = await api(b, 'GET', 'listings?platform=' + (boat ? 'avto' : 'navtika'));
    assert.ok(!other.items.some(row => row.id === id));
    for (const viewer of [null, b]) {
      const row = await api(viewer, 'GET', path);
      privateFieldsAbsent(row);
      assert.equal(row.images[row.data.coverIndex], images[input.data.coverIndex]);
      if (boat) assert.deepEqual([row.data.lengthM, row.data.beamM], [10.1, 3.42]);
      const { data, count, error } = await (viewer?.db || guest).from('listings').select('*', { count: 'exact' })
        .eq('platform', platform).eq('brand', brand).eq('model', model).eq('status', 'active')
        .gte('price', 24999).lte('price', 25001).eq('id', id);
      assert.ok(!error && count === 1 && data.length === count);
      privateFieldsAbsent(data);
    }
    assert.equal((await api(a,'GET',path+'/own-phone')).phone,boat ? phone : null);
    assert.equal((await api(b,'GET',path+'/own-phone')).phone,null);
    const contact = await api(b,'POST',path+'/contact',{});
    assert.equal(contact.phone,boat ? phone : null);
    await api(b, 'PUT', path, { price: 1 }, 403);
    const question = { listingId: id, message: 'TEST ' + marker + ' ' + platform + '. Ali je oglas na voljo? Odgovor ni potreben.' };
    assert.ok((await api(b, 'POST', 'emails/contact-seller', question)).id);
    await api(a, 'PUT', path, { price: 22000, data: { priceEur: 22000 } });
    assert.equal((await api(b, 'GET', path)).price, 22000);
    await api(a, 'PUT', path, { status: 'sold' });
    await api(b, 'GET', path, undefined, 404);
    await api(null, 'GET', path, undefined, 404);
    assert.ok(!(await api(b, 'GET', 'listings?platform=' + platform)).items.some(row => row.id === id));
    await api(b, 'POST', 'emails/contact-seller', question, 404);
    console.log(platform, 'sale OK');
  }
} catch (error) {
  console.error(error.message.slice(0, 120), error.cause?.code, error.stack?.split('\n').find(l => l.includes('sale-dev.mjs:')));
  process.exitCode = 1;
} finally {
  const cleanup = async fn => {
    try { await fn(); } catch { process.exitCode = 1; console.error('Cleanup failed, check', marker); }
  };
  for (const id of listings) await cleanup(async () => {
    const row = await ok(admin.from('listings').select('id').eq('id', id).eq('owner_id', a.id).maybeSingle());
    if (row) await api(a, 'DELETE', 'listings/' + id, undefined, 204);
  });
  for (const Key of photos) await cleanup(() => storage.send(new DeleteObjectCommand({ Bucket: e.R2_BUCKET, Key })));
  for (const id of users.reverse()) await cleanup(() => ok(admin.auth.admin.deleteUser(id)));
  storage.destroy();
  console.log('Cleanup ran for', users.length, 'users and', photos.length, 'photos');
}
