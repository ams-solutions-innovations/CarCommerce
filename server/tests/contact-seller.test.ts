import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', BREVO_API_KEY: 'fixture', TURNSTILE_SECRET_KEY: 'fixture', TURNSTILE_HOSTNAMES: 'fixture.example.test' });
process.env.NAVTIKA_EMAIL_PROVIDER = 'brevo';
const sender = '11111111-2222-4333-a444-555555555555';
const ownerId = '11111111-2222-4333-a444-666666666666';
const id = '33333333-2222-4333-a444-555555555555';
let listing: any = { owner_id: ownerId, status: 'active', platform: 'avto' };
let owner: any = { email: 'seller@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' };
let providerStatus = 201;
let providerOffline = false;
let deliveries: any[] = [];
let tokenCounter = 0;
let captchaResult: any = { success: true, action: 'contact_seller', hostname: 'fixture.example.test' };
let anonymous = false;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.includes('siteverify')) return Response.json(captchaResult);
  if (url === 'https://api.brevo.com/v3/smtp/email') {
    if (providerOffline) throw new Error('Simulated network failure');
    deliveries.push(JSON.parse(String(init?.body)));
    return Response.json(providerStatus === 201 ? { messageId: 'message-id' } : { message: 'rejected' }, { status: providerStatus });
  }
  throw new Error('Unexpected network request');
};
const { supabaseAdmin } = await import('../src/lib/supabase.js');
const { turnstileReplay } = await import('../src/lib/turnstile.js');
const usedTokens = new Set<string>();
turnstileReplay.claim = async (key: string) => { if (usedTokens.has(key)) return false; usedTokens.add(key); return true; };
const { quotaStore } = await import('../src/lib/abuse.js');
(quotaStore as any).run = async () => 0;
(quotaStore as any).remove = async () => 1;
const limits = await import('../src/plugins/rateLimit.js');
for (const limiter of [limits.ipEmailLimiter, limits.contactUserLimiter, limits.contactListingLimiter, limits.contactOwnerLimiter]) {
  (limiter as any).limit = async () => ({ success: true });
}
(supabaseAdmin as any).from = () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: listing, error: null }) }) }) });
(supabaseAdmin.auth.admin as any).getUserById = async () => ({ data: { user: owner }, error: null });
const { emailRoutes } = await import('../src/routes/emails.js');
const app = Fastify();
app.decorate('requireAuth', async (req: any) => { req.user = { id: sender, email: 'sender@example.test', isAnonymous: anonymous }; });
await app.register(emailRoutes, { prefix: '/api' });
const send = (payload: Record<string, unknown> = {}) => app.inject({ method: 'POST', url: '/api/emails/contact-seller', payload: { listingId: id, message: 'Hello <seller>', turnstileToken: `valid-${++tokenCounter}`, ...payload } });

test('resolves confirmed owner and platform from listing and ignores supplied recipient', async () => {
  deliveries = [];
  const res = await send({ toEmail: 'attacker@example.test', platform: 'navtika' });
  assert.equal(res.statusCode, 200);
  assert.equal(deliveries.length, 1);
  assert.deepEqual(deliveries[0].sender, { name: 'CarCommerce', email: 'info@carcommerce.net' });
  assert.deepEqual(deliveries[0].to, [{ email: 'seller@example.test' }]);
  assert.match(deliveries[0].htmlContent, /&lt;seller&gt;/);
  assert.doesNotMatch(res.body, /seller@example/);
});
test('Navtika uses the verified Brevo address and a distinct sender name', async () => {
  deliveries = [];
  listing.platform = 'navtika';
  try {
    assert.equal((await send({ platform: 'avto' })).statusCode, 200);
    assert.deepEqual(deliveries[0].sender, { name: 'MojaNavtika.si', email: 'info@carcommerce.net' });
    assert.deepEqual(deliveries[0].replyTo, { email: 'sender@example.test' });
  } finally { listing.platform = 'avto'; }
});
test('rejects missing and inactive listings, unconfirmed owners, and own listings', async () => {
  deliveries = [];
  for (const candidate of [null, { owner_id: ownerId, status: 'sold', platform: 'avto' }]) {
    listing = candidate;
    assert.equal((await send()).statusCode, 404);
  }
  listing = { owner_id: ownerId, status: 'active', platform: 'avto' };
  owner = { email: 'seller@example.test', email_confirmed_at: null };
  assert.equal((await send()).statusCode, 404);
  owner = { email: 'seller@example.test', email_confirmed_at: '2026-01-01' };
  listing.owner_id = sender;
  assert.equal((await send()).statusCode, 403);
  assert.equal(deliveries.length, 0);
  listing.owner_id = ownerId;
});
test('missing Turnstile token is rejected before sending', async () => {
  deliveries = [];
  assert.equal((await send({ turnstileToken: undefined })).statusCode, 403);
  assert.equal(deliveries.length, 0);
});
test('anonymous Auth sessions cannot send seller messages', async () => {
  deliveries = [];
  anonymous = true;
  assert.equal((await send()).statusCode, 401);
  assert.equal(deliveries.length, 0);
  anonymous = false;
});
test('Brevo rejection and network failure return sending errors', async () => {
  providerStatus = 400;
  assert.equal((await send()).statusCode, 502);
  providerStatus = 201;
  providerOffline = true;
  assert.equal((await send()).statusCode, 502);
  providerOffline = false;
});
test('a user quota rejection blocks delivery', async () => {
  deliveries = [];
  (limits.contactUserLimiter as any).limit = async () => ({ success: false });
  assert.equal((await send()).statusCode, 429);
  assert.equal(deliveries.length, 0);
  (limits.contactUserLimiter as any).limit = async () => ({ success: true });
});
test('rejects reused tokens, incorrect actions and unapproved hostnames', async () => {
  deliveries = [];
  assert.equal((await send({ turnstileToken: 'replay-test' })).statusCode, 200);
  assert.equal((await send({ turnstileToken: 'replay-test' })).statusCode, 403);
  captchaResult = { success: true, action: 'lead', hostname: 'fixture.example.test' };
  assert.equal((await send()).statusCode, 403);
  captchaResult = { success: true, action: 'contact_seller', hostname: 'attacker.example.test' };
  assert.equal((await send()).statusCode, 403);
  captchaResult = { success: true, action: 'contact_seller', hostname: 'fixture.example.test' };
  assert.equal(deliveries.length, 1);
});
test.after(async () => { await app.close(); });
