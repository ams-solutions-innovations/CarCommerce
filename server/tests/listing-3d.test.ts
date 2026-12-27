import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import sharp from 'sharp';
import { ZodError } from 'zod';
import { DeleteObjectsCommand, PutObjectCommand } from '@aws-sdk/client-s3';
Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service', SUPABASE_ANON_KEY: 'fixture-anon', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test/', TYPESENSE_HOST: 'search.example.test', TYPESENSE_ADMIN_API_KEY: 'fixture', TYPESENSE_SEARCH_ONLY_API_KEY: 'fixture', BREVO_API_KEY: 'fixture' });

const uid = '11111111-2222-4333-a444-555555555555', other = '11111111-2222-4333-a444-666666666666';
const id = '33333333-2222-4333-a444-555555555555', second = '33333333-2222-4333-a444-666666666666';
const file = (n: number, owner = uid) => `https://assets.example.test/listings/${owner}/3d/${n.toString(16).padStart(64, '0')}.webp`;
const photo = (n: number) => `https://assets.example.test/listings/${uid}/${second.replace(/.$/, String(n))}-${'a'.repeat(64)}.webp`;
const keys = (urls: string[]) => urls.map(url => url.replace('https://assets.example.test/', '')).sort();
const frames = Array.from({ length: 36 }, (_, i) => file(i));

// A small database: rows by id, answered the way the REST interface does.
let listings: Record<string, any>, views: Record<string, any>, unavailable = false;
globalThis.fetch = async (input: any, options: any = {}) => {
  const url = new URL(String(input)), method = options.method || 'GET';
  if (url.hostname !== 'fixture.supabase.co') throw new Error('External network disabled');
  const table = url.pathname.split('/').at(-1)!, body = options.body ? JSON.parse(options.body) : null;
  const eq = (column: string) => url.searchParams.get(column)?.replace(/^eq\./, '');
  if (table === 'listings') {
    if (method === 'DELETE') { delete listings[eq('id')!]; delete views[eq('id')!]; return new Response(null, { status: 204 }); }
    if (eq('id')) return Response.json(listings[eq('id')!] ?? null);
    if (unavailable) return Response.json({ message: 'unavailable' }, { status: 500 });
    return Response.json(Object.values(listings).filter(row => row.owner_id === eq('owner_id'))
      .map(row => ({ id: row.id, images: row.images, sorted: row.data?.images, listing_3d: views[row.id] ?? null })));
  }
  if (table === 'listing_3d') {
    if (method === 'GET') return Response.json(views[eq('listing_id')!] ?? null);
    if (method === 'DELETE') delete views[eq('listing_id')!];
    else views[body.listing_id] = body;
    return new Response(null, { status: 204 });
  }
  return Response.json([]);
};
const { r2 } = await import('../src/lib/r2.js');
const { ipUploadLimiter } = await import('../src/plugins/rateLimit.js');
const { typesense } = await import('../src/lib/typesense.js');
const { listingRoutes } = await import('../src/routes/listings.js');
const { uploadRoutes } = await import('../src/routes/uploads.js');
(typesense as any).collections = () => ({ documents: () => ({ delete: async () => ({}) }) });
let sent: any[] = [], limited: string[] = [], allowed = true;
(r2 as any).send = async (command: any) => { sent.push(command); return {}; };
(ipUploadLimiter as any).limit = async (key: string) => { limited.push(key); return { success: allowed, reset: Date.now() + 9000 }; };
const deleted = () => sent.filter(c => c instanceof DeleteObjectsCommand).flatMap(c => c.input.Delete.Objects.map((o: any) => o.Key)).sort();

async function appFor(user: { id: string; isAnonymous?: boolean } = { id: uid }) {
  const app = Fastify();
  app.decorate('requireAuth', async (req: any) => { req.user = user; req.accessToken = 'fixture-token'; });
  app.setErrorHandler((error: any, _req, reply) => reply.code(error instanceof ZodError ? 400 : error.statusCode ?? 500).send({}));
  await app.register(listingRoutes, { prefix: '/api' });
  await app.register(uploadRoutes, { prefix: '/api' });
  return app;
}
const row = (rowId: string, extra = {}) => ({ id: rowId, owner_id: uid, status: 'active', platform: 'avto', item_type: 'vehicle', images: [], data: {}, ...extra });
test.beforeEach(() => { sent = []; limited = []; allowed = true; unavailable = false; listings = { [id]: row(id) }; views = {}; });

test('a batch is cleaned, keeps its order and a repeated upload gives the same files', async () => {
  const app = await appFor();
  const jpeg = (width: number, height: number, background: string) => sharp({ create: { width, height, channels: 3, background } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '46/1 0/1 0/1' } }).jpeg().toBuffer();
  const images = await Promise.all([jpeg(1280, 720, 'red'), jpeg(4096, 2048, 'green'), jpeg(5000, 2500, 'blue')]);
  const payload = { images: images.map(image => ({ contentType: 'image/jpeg', image: image.toString('base64') })) };
  const first = await app.inject({ method: 'POST', url: '/api/uploads/3d', payload });
  assert.equal(first.statusCode, 200);
  const { urls } = first.json();
  const puts = sent.filter(c => c instanceof PutObjectCommand).map(c => c.input);
  assert.deepEqual(urls.map((url: string) => url.replace('https://assets.example.test/', '')), puts.map(put => put.Key));
  assert.ok(puts.every(put => new RegExp(`^listings/${uid}/3d/[0-9a-f]{64}\\.webp$`).test(put.Key) && put.ContentType === 'image/webp'));
  const stored = await Promise.all(puts.map(put => sharp(put.Body).metadata()));
  assert.deepEqual(stored.map(meta => [meta.format, meta.width, meta.height, meta.exif]), [['webp', 1280, 720, undefined], ['webp', 4096, 2048, undefined], ['webp', 4096, 2048, undefined]]);
  assert.deepEqual((await app.inject({ method: 'POST', url: '/api/uploads/3d', payload })).json().urls, urls);
  assert.deepEqual(limited.slice(0, 2), ['ip:127.0.0.1', 'ip:account:' + uid]);
  await app.close();
});

test('uploads refuse guests, too many images, other files and too many requests', async () => {
  const image = { contentType: 'image/webp', image: (await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).webp().toBuffer()).toString('base64') };
  const guest = await appFor({ id: uid, isAnonymous: true });
  assert.equal((await guest.inject({ method: 'POST', url: '/api/uploads/3d', payload: { images: [image] } })).statusCode, 401);
  await guest.close();
  const app = await appFor();
  for (const images of [[], Array(13).fill(image), [{ ...image, contentType: 'image/svg+xml' }], [{ ...image, contentType: 'image/jpeg' }], [{ ...image, image: 'bm90IGFuIGltYWdl' }]]) {
    assert.equal((await app.inject({ method: 'POST', url: '/api/uploads/3d', payload: { images } })).statusCode, 400);
  }
  allowed = false;
  assert.equal((await app.inject({ method: 'POST', url: '/api/uploads/3d', payload: { images: [image] } })).statusCode, 429);
  assert.equal(sent.length, 0);
  await app.close();
});

const put = async (payload: unknown, listing = id, user?: { id: string }) => {
  const app = await appFor(user);
  const answer = await app.inject({ method: 'PUT', url: `/api/listings/${listing}/3d`, payload: payload as object });
  await app.close();
  return answer.statusCode;
};
const interior = { url: file(100), lowest: -74, highest: 74 };

test('the owner saves, replaces and removes the view; only files that nothing shows are deleted', async () => {
  assert.equal(await put({ exterior: { frames }, interior, owner_id: other }), 204);
  assert.deepEqual([views[id].exterior, views[id].interior, views[id].owner_id], [{ frames }, interior, undefined]);
  assert.deepEqual(deleted(), []);

  // Another listing of the same seller shows two of the old files.
  listings[second] = row(second);
  views[second] = { listing_id: second, exterior: { frames: frames.slice(0, 2) }, interior: null };
  const next = Array.from({ length: 18 }, (_, i) => file(i + 30));
  assert.equal(await put({ exterior: { frames: next }, interior: null }), 204);
  assert.deepEqual(views[id].exterior, { frames: next });
  assert.equal(views[id].interior, null);
  assert.deepEqual(deleted(), keys([...frames.slice(2, 30), interior.url]));

  sent = [];
  assert.equal(await put({ exterior: null, interior: null }), 204);
  assert.equal(views[id], undefined);
  assert.deepEqual(deleted(), keys(next));
});

test('foreign addresses, other listings and incomplete bodies are refused', async () => {
  const bad = [
    { exterior: { frames: frames.with(3, file(3, other)) }, interior: null },
    { exterior: { frames: frames.with(3, 'https://evil.example/3d/' + 'a'.repeat(64) + '.webp') }, interior: null },
    { exterior: { frames: frames.with(3, `https://assets.example.test/listings/${uid}/3d/../../${other}/3d/${'a'.repeat(64)}.webp`) }, interior: null },
    { exterior: { frames: frames.with(3, photo(1)) }, interior: null },
    { exterior: { frames: frames.slice(0, 5) }, interior: null },
    { exterior: { frames: Array(49).fill(file(1)) }, interior: null },
    { exterior: null, interior: { ...interior, lowest: -91 } },
    { exterior: { frames } }, {},
  ];
  for (const payload of bad) assert.equal(await put(payload), 400);
  const good = { exterior: { frames }, interior: null };
  assert.equal(await put({ exterior: { frames: frames.map(url => url.replace(uid, other)) }, interior: null }, id, { id: other }), 403);
  assert.equal(await put(good, second), 404);
  listings[id].status = 'sold';
  assert.equal(await put(good), 409);
  for (const extra of [{ platform: 'navtika' }, { item_type: 'parts' }]) { listings[id] = row(id, extra); assert.equal(await put(good), 400); }
  assert.deepEqual([views, sent], [{}, []]);
});

const remove = async () => {
  const app = await appFor();
  const { statusCode } = await app.inject({ method: 'DELETE', url: `/api/listings/${id}` });
  await app.close();
  return statusCode;
};

test('deleting a car also deletes its photos and 3D files', async () => {
  listings[id] = row(id, { images: [photo(1), photo(2), 'https://elsewhere.example/a.webp'], data: { images: { exterior: [photo(1)], interior: [photo(3)] } } });
  listings[second] = row(second, { data: { images: { exterior: [photo(2)] } } });
  views[id] = { listing_id: id, exterior: { frames }, interior };
  assert.equal(await remove(), 204);
  assert.deepEqual(deleted(), keys([photo(1), photo(3), ...frames, interior.url]));
});

test('a boat keeps the current behaviour and a storage failure does not undo the deletion', async () => {
  listings[id] = row(id, { platform: 'navtika', images: [photo(1)] });
  assert.equal(await remove(), 204);
  assert.deepEqual(deleted(), []);
  listings[id] = row(id, { images: [photo(1)] });
  unavailable = true;
  assert.equal(await remove(), 204);
  assert.equal(listings[id], undefined);
  assert.deepEqual(deleted(), []);
});
