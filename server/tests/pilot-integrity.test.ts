import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service', SUPABASE_ANON_KEY: 'fixture-anon', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test' });
const id = '33333333-2222-4333-a444-555555555555';
const calls: { path: string; body: any }[] = [];
let reply: () => Response = () => Response.json(null);
globalThis.fetch = async (input, init) => {
  calls.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(init?.body ?? 'null')) });
  return reply();
};
const { reserve, quotaStore, viewStore } = await import('../src/lib/abuse.js');
const { audit } = await import('../src/lib/audit.js');
const { globalStore, globalDecision } = await import('../src/plugins/rateLimit.js');
const { listingRoutes } = await import('../src/routes/listings.js');

test('audit entries use the public function and a failure is reported without breaking the request', async t => {
  const logged: string[] = [];
  t.mock.method(console, 'error', (line: string) => { logged.push(line); });
  reply = () => new Response(null, { status: 204 });
  await audit({ actorId: id, action: 'listing.update', targetType: 'listing', targetId: id });
  assert.equal(calls.at(-1)!.path, '/rest/v1/rpc/write_audit');
  assert.deepEqual(calls.at(-1)!.body, { p_actor: id, p_action: 'listing.update', p_target_type: 'listing', p_target_id: id, p_metadata: {} });
  assert.equal(logged.length, 0);
  reply = () => Response.json({ code: 'PGRST202', message: 'missing' }, { status: 404 });
  await audit({ actorId: id, action: 'listing.delete' });
  assert.match(logged[0], /Audit write failed.*listing\.delete.*PGRST202/);
});

test('each quota subject keeps its own cap', async t => {
  let args: unknown[] = [];
  t.mock.method(quotaStore, 'run', async (_keys: string[], values: unknown[]) => { args = values; return 0; });
  await reserve('signup', ['ip:1', 'email:a'], [20, 5], 3600);
  assert.deepEqual([args[0], ...args.slice(2)], [3600000, 20, 5]);
  await reserve('duplicate', ['x'], 1, 300);
  assert.deepEqual(args.slice(2), [1]);
  await assert.rejects(reserve('signup', ['ip:1', 'email:a'], [20], 3600), /Missing limit/);
});

test('a visit returns recorded totals and repeat visitors are not new', async t => {
  const app = Fastify();
  app.decorate('requireAuth', async () => {});
  app.decorateRequest('user', null);
  await app.register(listingRoutes, { prefix: '/api' });
  t.after(() => app.close());
  const seen = new Set<string>();
  let redisUp = true;
  t.mock.method(viewStore, 'claim', async (key: string) => {
    if (!redisUp) throw new Error('offline');
    assert.ok(!key.includes('127.0.0.1'));
    return !seen.has(key) && Boolean(seen.add(key));
  });
  const view = (listing = id) => app.inject({ method: 'POST', url: `/api/listings/${listing}/view` });
  reply = () => Response.json({ today: 1, week: 2, total: 3 });
  const first = await view();
  assert.deepEqual([first.statusCode, first.json()], [200, { today: 1, week: 2, total: 3 }]);
  assert.deepEqual(calls.at(-1), { path: '/rest/v1/rpc/record_listing_view', body: { p_listing: id, p_viewer: null, p_new: true } });
  await view();
  assert.equal(calls.at(-1)!.body.p_new, false);
  redisUp = false;
  assert.equal((await view()).statusCode, 200);
  assert.equal(calls.at(-1)!.body.p_new, false);
  reply = () => Response.json(null);
  assert.equal((await view()).statusCode, 404);
  reply = () => Response.json({ code: 'XX000', message: 'down' }, { status: 500 });
  assert.equal((await view()).statusCode, 503);
});

test('a listing cannot store an image address that closes an attribute', async t => {
  const app = Fastify();
  app.decorate('requireAuth', async (req: any) => { req.user = { id }; req.accessToken = 'fixture'; });
  app.setErrorHandler((error: any, _req, res) => res.code(error.name === 'ZodError' ? 400 : 500).send({}));
  await app.register(listingRoutes, { prefix: '/api' });
  t.after(() => app.close());
  const before = calls.length;
  for (const bad of ['https://x.test/a.webp?" onerror="alert(1)', 'javascript:alert(1)', "https://x.test/'a"]) {
    for (const payload of [{ images: [bad] }, { data: { images: { exterior: [bad] } } }, { data: { images: { interior: [bad] } } }, { data: { images: { exterior: bad } } }]) {
      const response = await app.inject({ method: 'PUT', url: `/api/listings/${id}`, payload });
      assert.equal(response.statusCode, 400, JSON.stringify(payload));
    }
  }
  assert.equal(calls.length, before);
});

test('a new price or a sale leaves the photos and the rest of the listing as they are', async t => {
  const app = Fastify();
  app.decorate('requireAuth', async (req: any) => { req.user = { id }; req.accessToken = 'fixture'; });
  await app.register(listingRoutes, { prefix: '/api' });
  t.after(() => app.close());
  const photos = ['https://x.test/a.webp'];
  const data = { make: 'Porsche', priceEur: 62900, salePriceEur: 59900, images: { exterior: photos, interior: [] } };
  reply = () => Response.json({ id, owner_id: id, status: 'sold', price: 62900, images: photos, data });
  const written = async (payload: object) => {
    const before = calls.length;
    const response = await app.inject({ method: 'PUT', url: `/api/listings/${id}`, payload });
    assert.equal(response.statusCode, 200);
    return calls.slice(before).filter(({ path, body }) => path === '/rest/v1/listings' && body).map(({ body }) => body);
  };
  // The seller ends the reduced price.
  const prices = { priceEur: 55000, salePriceEur: null, callForPrice: false };
  assert.deepEqual(await written({ price: 55000, data: prices }), [{ price: 55000, data: { ...data, ...prices } }]);
  const [sold] = await written({ status: 'sold' });
  assert.deepEqual(Object.keys(sold).sort(), ['data', 'status']);
  // Removing every photo is still possible when the seller asks for it.
  assert.deepEqual((await written({ images: [] }))[0].images, []);
});

test('browsing continues on a local limit while Redis is down and recovers later', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const errors: string[] = [];
  const req = { ip: '192.0.2.1', user: null, log: { error: (line: string) => errors.push(line) } } as any;
  let checks = 0;
  const store = t.mock.method(globalStore, 'check', async () => { checks++; throw new Error('offline'); });
  const results = [];
  for (let i = 0; i < 121; i++) results.push(await globalDecision(req));
  assert.deepEqual([results[0].success, results[119].success, results[120].success], [true, true, false]);
  assert.equal((await globalDecision({ ...req, ip: '192.0.2.2' })).success, true);
  assert.deepEqual([checks, errors.length], [1, 1]);
  t.mock.timers.setTime(1_011_000);
  store.mock.mockImplementation(async () => [true, { success: true, limit: 120, remaining: 119, reset: 0 }] as any);
  assert.equal((await globalDecision(req)).banned, true);
});
