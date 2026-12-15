import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', BREVO_API_KEY: 'fixture', RESEND_API_KEY: 'fixture', CRON_SECRET: 'test-cron-secret' });
const { internalRoutes, dependencyChecks } = await import('../src/routes/internal.js');
const app = Fastify();
await app.register(internalRoutes, { prefix: '/internal' });
for (const key of ['redis', 'supabase', 'r2'] as const) dependencyChecks[key] = async () => true;

test('diagnostic is protected and reports healthy services', async () => {
  assert.equal((await app.inject({ method: 'GET', url: '/internal/dependencies' })).statusCode, 401);
  const res = await app.inject({ method: 'GET', url: '/internal/dependencies', headers: { 'x-cron-secret': 'test-cron-secret' } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().checks.navtikaMailConfigured, true);
});
test('a failed dependency produces a clear degraded response', async () => {
  dependencyChecks.r2 = async () => false;
  const res = await app.inject({ method: 'GET', url: '/internal/dependencies', headers: { 'x-cron-secret': 'test-cron-secret' } });
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.json().checks, { redis: true, supabase: true, r2: false, avtoMailConfigured: true, navtikaMailConfigured: true });
  assert.doesNotMatch(res.body, /test-cron-secret|fixture-service/);
});
test.after(async () => { await app.close(); });
