import test from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', BREVO_API_KEY: 'fixture-key', BREVO_FROM_EMAIL: 'info@example.test', RESEND_API_KEY: 'old', NAVTIKA_EMAIL_PROVIDER: 'resend' });
const sent: { url: string; key: string | null; body: any }[] = [];
let answer = () => Response.json({ messageId: 'message-id' }, { status: 201 });
globalThis.fetch = async (input, init) => {
  sent.push({ url: String(input), key: new Headers(init?.headers).get('api-key'), body: JSON.parse(String(init?.body)) });
  return answer();
};
const { env } = await import('../src/config/env.js');
const { emailAvailable, sendEmail } = await import('../src/lib/email.js');
const mail = { to: 'buyer@example.test', subject: 'Zadeva', html: '<p>Besedilo</p>' };

test('both portals send through Brevo, each under its own name', async () => {
  assert.deepEqual(await sendEmail({ ...mail, platform: 'navtika', replyTo: 'seller@example.test' }), { data: { id: 'message-id' }, error: null });
  await sendEmail({ ...mail, platform: 'avto' });
  assert.deepEqual(sent.map((s) => [s.url, s.key, s.body.sender]), [
    ['https://api.brevo.com/v3/smtp/email', 'fixture-key', { name: 'MojaNavtika.si', email: 'info@example.test' }],
    ['https://api.brevo.com/v3/smtp/email', 'fixture-key', { name: 'CarCommerce', email: 'info@example.test' }],
  ]);
  assert.deepEqual(sent[0].body.to, [{ email: 'buyer@example.test' }]);
  assert.deepEqual(sent[0].body.replyTo, { email: 'seller@example.test' });
});

test('reserved test addresses never reach Brevo', async () => {
  sent.length = 0;
  const skipped = { data: { id: 'not-sent-reserved-address' }, error: null };
  assert.deepEqual(await sendEmail({ ...mail, to: 'e2e-buyer@example.invalid', platform: 'avto' }), skipped);
  assert.deepEqual(await sendEmail({ ...mail, to: ['A@EXAMPLE.INVALID', 'b@x.invalid'], platform: 'navtika' }), skipped);
  assert.equal(sent.length, 0);
  await sendEmail({ ...mail, to: ['e2e@example.invalid', 'buyer@example.test', 'invalid@invalid.example.test'], platform: 'avto' });
  assert.deepEqual(sent.map((s) => s.body.to), [[{ email: 'buyer@example.test' }, { email: 'invalid@invalid.example.test' }]]);
});

test('a refusal and an answer without an ID are told apart', async () => {
  answer = () => Response.json({ message: 'secret detail' }, { status: 400 });
  assert.deepEqual(await sendEmail({ ...mail, platform: 'navtika' }), { data: null, error: { name: 'BrevoError' } });
  answer = () => Response.json({}, { status: 201 });
  assert.deepEqual(await sendEmail({ ...mail, platform: 'navtika' }), { data: null, error: { name: 'BrevoInvalidResponse' } });
});

test('without a key nothing is sent for either portal', async () => {
  (env as { BREVO_API_KEY?: string }).BREVO_API_KEY = undefined;
  sent.length = 0;
  assert.equal(emailAvailable('avto') || emailAvailable('navtika'), false);
  await assert.rejects(sendEmail({ ...mail, platform: 'navtika' }), /not configured/);
  assert.equal(sent.length, 0);
});
