import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service', SUPABASE_ANON_KEY: 'fixture-anon', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test' });
const id = '33333333-2222-4333-a444-555555555555';
let status = 'active';
const observed: string[] = [];
globalThis.fetch = async (input, init) => {
  assert.equal(new URL(String(input)).pathname, '/rest/v1/listings');
  const authorization = new Headers(init?.headers).get('authorization') || '';
  observed.push(authorization);
  const allowed = status === 'active' || authorization === 'Bearer owner-token' || authorization === 'Bearer admin-token';
  return allowed
    ? Response.json({ id, status })
    : Response.json({ code: 'PGRST116', message: 'Not found' }, { status: 406 });
};
const { listingRoutes } = await import('../src/routes/listings.js');
const app = Fastify();
app.decorate('requireAuth', async () => {});
app.addHook('onRequest', async req => { (req as any).accessToken = req.headers.authorization?.replace(/^Bearer /, '') ?? null; });
await app.register(listingRoutes, { prefix: '/api' });
const get = (token?: string) => app.inject({ method: 'GET', url: `/api/listings/${id}`, headers: token ? { authorization: `Bearer ${token}` } : {} });

test('active listings are publicly readable without service-role access', async () => {
  status = 'active';
  assert.equal((await get()).statusCode, 200);
  assert.equal(observed.at(-1), 'Bearer fixture-anon');
});
test('inactive listing reads use the caller identity and preserve owner and admin access', async () => {
  status = 'draft';
  assert.equal((await get()).statusCode, 404);
  assert.equal((await get('other-token')).statusCode, 404);
  assert.equal((await get('owner-token')).statusCode, 200);
  assert.equal((await get('admin-token')).statusCode, 200);
  assert.ok(observed.every(value => value !== 'Bearer fixture-service'));
});
test.after(async () => { await app.close(); });
