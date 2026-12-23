import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const base: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: 'production', APP_ENV: 'production', GATEWAY_SECRET: 'a'.repeat(48),
  SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture',
  UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture',
  R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture',
  R2_PUBLIC_BASE_URL: 'https://assets.example.test', BREVO_API_KEY: '', TURNSTILE_SECRET_KEY: '', TURNSTILE_HOSTNAMES: '',
};
function start(extra: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', "import('./src/config/env.ts')"], { env: { ...base, ...extra }, encoding: 'utf8' });
}
test('production rejects missing and unsafe security configuration', () => {
  const missing = start();
  assert.notEqual(start({ GATEWAY_SECRET: undefined, TURNSTILE_SECRET_KEY:'configured', TURNSTILE_HOSTNAMES:'carcommerce.net', BREVO_API_KEY:'configured' }).status, 0);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /TURNSTILE_SECRET_KEY/);
  assert.match(missing.stderr, /TURNSTILE_HOSTNAMES/);
  assert.match(missing.stderr, /BREVO_API_KEY/);
  assert.notEqual(start({ TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA', TURNSTILE_HOSTNAMES: 'carcommerce.net', BREVO_API_KEY: 'configured' }).status, 0);
  assert.notEqual(start({ TURNSTILE_SECRET_KEY: 'configured', TURNSTILE_HOSTNAMES: 'localhost', BREVO_API_KEY: 'configured' }).status, 0);
});
test('production accepts configured security and explicit development stays usable', () => {
  assert.equal(start({ TURNSTILE_SECRET_KEY: 'configured', TURNSTILE_HOSTNAMES: 'carcommerce.net', BREVO_API_KEY: 'configured' }).status, 0);
  assert.equal(start({ APP_ENV: 'development' }).status, 0);
});
test('variables of the former mail provider are ignored', () => {
  assert.equal(start({ TURNSTILE_SECRET_KEY: 'configured', TURNSTILE_HOSTNAMES: 'carcommerce.net', BREVO_API_KEY: 'configured',
    RESEND_API_KEY: 'old', RESEND_FROM_NAVTIKA: 'old', RESEND_WEBHOOK_SECRET: 'old', NAVTIKA_EMAIL_PROVIDER: 'anything' }).status, 0);
});
test('auctions are off by default and a live payment key is refused outside production', () => {
  const secure = { TURNSTILE_SECRET_KEY: 'configured', TURNSTILE_HOSTNAMES: 'carcommerce.net', BREVO_API_KEY: 'configured' };
  const value = (extra: NodeJS.ProcessEnv, expression: string) => spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e',
    `import('./src/config/env.ts').then(m => { const { env, isProduction } = m; console.log(${expression}); })`],
    { env: { ...base, ...secure, ...extra }, encoding: 'utf8' }).stdout.trim();
  for (const [setting, expected] of [[undefined, 'false'], ['', 'false'], ['1', 'false'], ['yes', 'false'], ['true', 'true']] as const) {
    assert.equal(value({ AUCTIONS_ENABLED: setting }, 'env.AUCTIONS_ENABLED'), expected);
  }
  assert.equal(value({ APP_ENV: undefined }, 'isProduction'), 'true');
  assert.equal(value({ APP_ENV: 'development' }, 'isProduction'), 'false');
  assert.equal(value({ PORTAL_URL_AVTO: '' }, 'env.PORTAL_URL_AVTO'), 'https://carcommerce.net');
  for (const key of ['sk_live_x', 'rk_live_x']) {
    const refused = start({ ...secure, APP_ENV: 'development', STRIPE_SECRET_KEY: key });
    assert.notEqual(refused.status, 0);
    assert.ok(!(refused.stderr + refused.stdout).includes(key));
    assert.equal(start({ ...secure, STRIPE_SECRET_KEY: key }).status, 0);
  }
  assert.equal(start({ ...secure, APP_ENV: 'development', STRIPE_SECRET_KEY: 'sk_test_x' }).status, 0);
});
