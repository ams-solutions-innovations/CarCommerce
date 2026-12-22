import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test' });
const id = '33333333-2222-4333-a444-555555555555';
let contact: Record<string, unknown> = {};
let status = 'active';
let prefs: Record<string, boolean> = {};
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  assert.equal(url.hostname, 'fixture.supabase.co');
  if (url.pathname.endsWith('/listing_contact_vault')) return Response.json({phone:contact.phone,email:contact.email});
  if (url.pathname.endsWith('/listings')) return Response.json({ owner_id: 'owner', status, data: { contact } });
  if (url.pathname.endsWith('/profiles')) return Response.json({ phone: '+386123', email: 'seller@example.invalid', prefs });
  throw new Error('Unexpected request');
};
const { revealLimiter, revealUserLimiter } = await import('../src/plugins/rateLimit.js');
for (const limiter of [revealLimiter, revealUserLimiter]) (limiter as any).limit = async () => ({ success: true });
const { leadRoutes } = await import('../src/routes/leads.js');
const app = Fastify();
app.decorate('requireAuth', async (req: any) => { req.user = { id: 'buyer' }; });
await app.register(leadRoutes, { prefix: '/api' });

test('listing and profile privacy choices both prevent contact disclosure', async () => {
  for (const choice of [
    { contact: { showEmail: false, showPhone: false }, prefs: {} },
    { contact: { showEmail: true, showPhone: true, email: 'public@example.invalid', phone: '123' }, prefs: { hideEmail: true, hidePhone: true } },
    { contact: { showEmail: 'false', showPhone: 'true', email: 'public@example.invalid', phone: '123' }, prefs: {} },
    { contact: { showEmail: true, showPhone: true }, prefs: {} },
    { contact: {}, prefs: {} },
  ]) {
    contact = choice.contact; prefs = choice.prefs;
    const response = await app.inject({ method: 'POST', url: `/api/listings/${id}/contact`, payload: {} });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { email: null, phone: null });
  }
  contact = { showPhone: true, phone: '456', showEmail: true, email: 'ad@example.invalid' }; prefs = {};
  const response = await app.inject({ method: 'POST', url: `/api/listings/${id}/contact`, payload: {} });
  assert.deepEqual(response.json(), { email: 'ad@example.invalid', phone: '456' });
  for (status of ['sold','removed','expired','draft']) {
    const inactive = await app.inject({ method: 'POST', url: `/api/listings/${id}/contact`, payload: {} });
    assert.equal(inactive.statusCode, 404);
  }
});
test.after(async () => { await app.close(); });
