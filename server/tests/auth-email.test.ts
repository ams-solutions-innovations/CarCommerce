import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import Fastify from 'fastify';
import rawBody from 'fastify-raw-body';

const key = randomBytes(32);
Object.assign(process.env, {
  NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test',
  SUPABASE_ANON_KEY: 'test', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'test',
  R2_ACCOUNT_ID: 'test', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test', R2_BUCKET: 'test',
  R2_PUBLIC_BASE_URL: 'https://assets.example.test', BREVO_API_KEY: 'test', NAVTIKA_EMAIL_PROVIDER: 'brevo',
  AUTH_EMAIL_HOOK_SECRET: 'v1,whsec_' + key.toString('base64'),
});
const { authMessages, authEmailHook, authDelivery } = await import('../src/routes/authEmail.js');
const app = Fastify();
await app.register(rawBody, { global: false, encoding: false });
await app.register(authEmailHook);
const sent = new Map<string, string>();
Object.assign(authDelivery, {
  claim: async (k: string) => {
    if (sent.has(k)) return null;
    sent.set(k, 'sending');
    return 'OK';
  },
  status: async (k: string) => sent.get(k),
  retry: async (k: string) => sent.delete(k),
  complete: async (k: string) => sent.set(k, 'sent'),
});
const user = { email: 'old@example.test', new_email: 'new@example.test' };
const data = { email_action_type: 'signup', redirect_to: 'https://example.test/CarCommerce/navtika/zacetek?kind=private', token_hash: 'abc' };
test('auth links use the configured Supabase project and preserve the portal', () => {
  const [signup] = authMessages({ user, email_data: data });
  assert.equal(signup.platform, 'navtika');
  const url = new URL(signup.html.match(/href="([^"]+)"/)![1]!.replaceAll('&amp;', '&'));
  assert.equal(url.origin, 'https://fixture.supabase.co');
  assert.equal(url.searchParams.get('redirect_to'), data.redirect_to);
  assert.equal(url.searchParams.get('token'), 'abc');
  assert.equal(url.searchParams.get('type'), 'signup');
});
test('standalone auth redirects select the matching sender', () => {
  for (const [host, platform] of [['carcommerce.net', 'avto'], ['navtika.carcommerce.net', 'navtika']]) {
    const redirect_to = 'https://' + host + '/ponastavi-geslo';
    const [reset] = authMessages({ user, email_data: { ...data, email_action_type: 'recovery', redirect_to } });
    assert.equal(reset.platform, platform);
    assert.ok(reset.html.includes(encodeURIComponent(redirect_to)));
  }
});
test('secure email change separates tokens and recipients', () => {
  const [old, next] = authMessages({ user, email_data: { ...data, email_action_type: 'email_change', token_hash_new: 'xyz' } });
  assert.equal(old.to, user.email);
  assert.match(old.html, /token=xyz/);
  assert.equal(next.to, user.new_email);
  assert.match(next.html, /token=abc/);
  assert.throws(() => authMessages({ user, email_data: { email_action_type: 'recovery' } }));
});
test('signature validation, retries and idempotent redelivery', async () => {
  let requests = 0;
  globalThis.fetch = async () => ++requests === 1 ? Response.json({}, {status: 400}) : Response.json({messageId: 'ok'});
  const payload = JSON.stringify({user, email_data: data});
  const ts = String(Math.floor(Date.now()/1000));
  const signature = createHmac('sha256', key).update('test.' + ts + '.' + payload).digest('base64');
  const send = (body: string) => app.inject({ method: 'POST', url: '/auth-email', payload: body, headers: {
    'content-type': 'application/json', 'webhook-id': 'test', 'webhook-timestamp': ts, 'webhook-signature': 'v1,' + signature,
  } });
  assert.equal((await send(payload + ' ')).statusCode, 401);
  assert.equal(requests, 0);
  assert.equal((await send(payload)).statusCode, 502);
  assert.equal((await send(payload)).statusCode, 200);
  assert.equal((await send(payload)).statusCode, 200);
  assert.equal(requests, 2);
});
test.after(() => app.close());
