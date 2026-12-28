import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import Fastify from 'fastify';
import rawBody from 'fastify-raw-body';
import { ZodError } from 'zod';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', CRON_SECRET: 'fixture-cron', BREVO_API_KEY: 'fixture', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' });
const id = '33333333-2222-4333-a444-555555555555';
const payment = '44444444-2222-4333-a444-555555555555';
const userId = '55555555-2222-4333-a444-555555555555';

// Every outgoing call lands here; an unexpected host fails the test.
const calls: { host: string; path: string; body: any; headers: Headers }[] = [];
let database: (name: string, args: any) => unknown = () => null;
let stripe: () => Response = () => Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
let mail: () => Response = () => Response.json({ messageId: 'fixture' });
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const text = String(init?.body ?? '');
  const body = url.hostname === 'api.stripe.com' ? Object.fromEntries(new URLSearchParams(text)) : JSON.parse(text || 'null');
  calls.push({ host: url.hostname, path: url.pathname, body, headers: new Headers(init?.headers) });
  if (url.hostname === 'api.stripe.com') return stripe();
  if (url.hostname === 'api.brevo.com') return mail();
  assert.equal(url.hostname, 'fixture.supabase.co');
  const result = database(url.pathname.split('/').at(-1)!, body);
  return result instanceof Response ? result : Response.json(result ?? null);
};
const violation = (code: string, message: string) => Response.json({ code, message }, { status: 400 });

const { env } = await import('../src/config/env.js');
const { auctionRoutes } = await import('../src/routes/auctions.js');
const { webhookRoutes } = await import('../src/routes/webhooks.js');
const { internalRoutes } = await import('../src/routes/internal.js');
const { sendAuctionMail, auctionMail, mayReceive } = await import('../src/lib/auctionMail.js');
const { startAuctionJobs } = await import('../src/lib/auctionJobs.js');
const { listingFee } = await import('../src/lib/stripe.js');

const app = Fastify();
app.setErrorHandler((error, _req, reply) => {
  const status = error instanceof ZodError ? 400 : (error as { statusCode?: number }).statusCode ?? 500;
  return reply.code(status).send({ error: status < 500 ? (error as Error).message : 'fault' });
});
app.decorateRequest('user', null);
app.addHook('onRequest', async (req) => { if (req.headers.authorization) req.user = { id: userId, email: 'buyer@example.test', isAnonymous: false }; });
app.decorate('requireAuth', async (req, reply) => { if (!req.user) reply.code(401).send({ error: 'Authentication required' }); });
await app.register(rawBody, { field: 'rawBody', global: false, encoding: false });
await app.register(auctionRoutes, { prefix: '/api' });
await app.register(webhookRoutes, { prefix: '/webhooks' });
await app.register(internalRoutes, { prefix: '/internal' });
test.after(() => app.close());

type Method = 'GET' | 'POST' | 'PUT';
const call = (method: Method, url: string, payload?: object, headers: Record<string, string> = { authorization: 'fixture' }) => app.inject({ method, url, payload, headers });
const set = (values: Partial<typeof env>) => Object.assign(env, values);
const clean = (enabled = true) => {
  calls.length = 0;
  database = () => null;
  set({ AUCTIONS_ENABLED: enabled, STRIPE_SECRET_KEY: undefined, STRIPE_WEBHOOK_SECRET: undefined, AUCTION_EMAIL_ALLOWLIST: '' });
};
const creation = {
  requestId: id,
  listing: { platform: 'avto', title: 'Dovolj dolg naslov', description: 'Opis vozila, ki je dovolj dolg za objavo.', brand: 'QA', model: 'M', year: 2020, images: [], data: { currentBid: 9, contact: { phone: '+38640111222' } } },
  auction: { type: 'silent', startPrice: 1000, reservePrice: 2000, durationDays: 10, cashAllowed: true, accepted: true, signature: { type: 'drawn', image: 'data:image/png;base64,AAAA' } },
};

test('with the switch off nothing can be written and no job runs', async () => {
  clean(false);
  assert.deepEqual((await call('GET', '/api/auctions/config', undefined, {})).json(), { enabled: false, payments: 'unavailable' });
  for (const [method, url, body] of [
    ['POST', '/api/auctions', creation], ['POST', `/api/auctions/${id}/bids`, { amount: 100, accepted: true }],
    ['POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee' }], ['POST', `/api/auctions/${id}/cancel`, {}],
    ['PUT', `/api/auctions/${id}/notifications`, {}], ['PUT', '/api/auctions/alerts', {}],
    ['GET', '/api/auctions?platform=avto'], ['GET', '/api/auctions/mine'], ['GET', '/api/auctions/alerts?platform=avto'],
  ] as [Method, string, object?][]) {
    const res = await call(method, url, body);
    assert.equal(res.statusCode, 403, url);
    assert.equal(res.json().error, 'Auctions are read-only during the pilot');
  }
  const cron = await call('POST', '/internal/cron/close-auctions', undefined, { 'x-cron-secret': 'fixture-cron' });
  assert.deepEqual(cron.json(), { ok: true, enabled: false });
  assert.equal(startAuctionJobs(app), false);
  assert.equal(calls.length, 0);
});

test('a visitor and a signed-in viewer read through the filtered view', async () => {
  clean(false);
  database = () => ({ id, status: 'active' });
  await call('GET', `/api/auctions/${id}`, undefined, {});
  assert.deepEqual([calls[0].path, calls[0].body], ['/rest/v1/rpc/auction_view', { p_auction: id, p_viewer: null }]);
  await call('GET', `/api/auctions/${id}`);
  assert.equal(calls[1].body.p_viewer, userId);
  database = () => null;
  assert.equal((await call('GET', `/api/auctions/${id}`)).statusCode, 404);
});

test('writes need a signed-in user and the user comes from the token', async () => {
  clean();
  assert.equal((await call('POST', `/api/auctions/${id}/bids`, { amount: 100, accepted: true }, {})).statusCode, 401);
  assert.equal(calls.length, 0);
  database = () => ({ id });
  await call('POST', `/api/auctions/${id}/bids`, { amount: 100, accepted: true, p_user: id, user: id });
  assert.equal(calls[0].body.p_user, userId);
});

test('the server sets the price and drops fields a client must not choose', async () => {
  clean();
  database = () => ({ id, status: 'awaiting_payment' });
  assert.deepEqual([listingFee(7), listingFee(10)], [49.99, 54.98]);
  const res = await call('POST', '/api/auctions', { ...creation, auction: { ...creation.auction, fee: 0, listing_fee: 0 } });
  assert.equal(res.statusCode, 201);
  const args = calls[0].body;
  assert.equal(args.p_auction.fee, 54.98);
  assert.equal(args.p_user, userId);
  assert.equal(args.p_listing.data.currentBid, undefined);
  calls.length = 0;
  for (const auction of [{ accepted: false }, { startPrice: 10 }, { durationDays: 30 }, { type: 'open' }, { signature: { type: 'drawn', image: 'data:image/svg+xml,<svg onload=1>' } }]) {
    assert.equal((await call('POST', '/api/auctions', { ...creation, auction: { ...creation.auction, ...auction } })).statusCode, 400);
  }
  assert.equal(calls.length, 0);
});

test('rule violations are shown, faults are not', async () => {
  clean();
  database = () => violation('PT409', 'Ponudba mora biti vsaj 1050.00 €.');
  const low = await call('POST', `/api/auctions/${id}/bids`, { amount: 100, accepted: true });
  assert.deepEqual([low.statusCode, low.json().error], [409, 'Ponudba mora biti vsaj 1050.00 €.']);
  database = () => violation('42703', 'column secret_name does not exist');
  const fault = await call('POST', `/api/auctions/${id}/bids`, { amount: 100, accepted: true });
  assert.equal(fault.statusCode, 500);
  assert.ok(!fault.body.includes('secret_name'));
});

test('without a payment key a fee is a labelled test and never contacts Stripe', async () => {
  clean();
  database = () => ({ id, status: 'active', is_test: true });
  assert.equal((await call('GET', '/api/auctions/config', undefined, {})).json().payments, 'test');
  const res = await call('POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee' });
  assert.equal(res.json().test, true);
  assert.deepEqual(calls.map(c => c.path), ['/rest/v1/rpc/test_auction_payment']);
});

test('a live key or a missing webhook secret outside production cannot start a payment', async () => {
  for (const keys of [{ STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' }, { STRIPE_SECRET_KEY: 'sk_test_x' }]) {
    clean();
    set(keys);
    assert.equal((await call('POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee' })).statusCode, 503);
    assert.equal((await call('POST', '/api/auctions', creation)).statusCode, 503);
    assert.equal(calls.length, 0);
  }
});

test('production without a live key answers 503 and changes nothing', () => {
  const script = `
    let used = 0; globalThis.fetch = async () => { used++; return Response.json(null); };
    const { default: Fastify } = await import('fastify');
    const { auctionRoutes } = await import('./src/routes/auctions.ts');
    const { writeLimiter } = await import('./src/plugins/rateLimit.ts');
    writeLimiter.limit = async () => ({ success: true });
    const app = Fastify();
    app.decorate('requireAuth', async req => { req.user = { id: '${userId}' }; });
    await app.register(auctionRoutes);
    const config = (await app.inject('/auctions/config')).json();
    const create = await app.inject({ method: 'POST', url: '/auctions', payload: ${JSON.stringify(creation)} });
    const pay = await app.inject({ method: 'POST', url: '/auctions/${id}/pay', payload: { flow: 'listing_fee' } });
    console.log('RESULT ' + JSON.stringify([config, create.statusCode, pay.statusCode, used]));
    process.exit(0);`;
  for (const key of ['', 'sk_test_x']) {
    const run = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production', APP_ENV: 'production', AUCTIONS_ENABLED: 'true', STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: 'whsec_x', GATEWAY_SECRET: 'a'.repeat(48), TURNSTILE_SECRET_KEY: 'configured', TURNSTILE_HOSTNAMES: 'carcommerce.net' } });
    assert.match(run.stdout, /RESULT/, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout.split('RESULT ')[1]), [{ enabled: true, payments: 'unavailable' }, 503, 503, 0]);
  }
});

const checkout = { payment_id: payment, attempt: 2, url: null, started_at: '2026-12-22T10:00:00Z', amount: 49.99, currency: 'eur', platform: 'avto', title: 'Dovolj dolg naslov' };
test('checkout uses the stored amount, one key per attempt and a fixed return address', async () => {
  clean();
  set({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' });
  database = (name) => name === 'begin_auction_checkout' ? checkout : true;
  const res = await call('POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee', amount: 1 }, { authorization: 'x', origin: 'https://evil.example' });
  assert.deepEqual(res.json(), { url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
  const sent = calls.find(c => c.host === 'api.stripe.com')!;
  assert.equal(sent.path, '/v1/checkout/sessions');
  assert.equal(sent.body['line_items[0][price_data][unit_amount]'], '4999');
  assert.equal(sent.body['metadata[paymentId]'], payment);
  assert.equal(sent.body.success_url, `https://carcommerce.net/drazba?id=${id}&placilo=uspeh`);
  assert.equal(sent.headers.get('idempotency-key'), `auction:${payment}:2`);
  assert.deepEqual(calls.at(-1)!.body, { p_payment: payment, p_attempt: 2, p_session: 'cs_test_1', p_url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
  assert.ok(!calls.some(c => /test_auction|confirm/.test(c.path)), 'opening the page pays nothing');

  calls.length = 0;
  database = () => ({ ...checkout, url: 'https://checkout.stripe.com/open' });
  assert.equal((await call('POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee' })).json().url, 'https://checkout.stripe.com/open');
  assert.equal(calls.length, 1);

  database = (name) => name === 'begin_auction_checkout' ? checkout : true;
  stripe = () => Response.json({ error: { type: 'invalid_request_error', message: 'secret detail' } }, { status: 400 });
  const failed = await call('POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee' });
  assert.equal(failed.statusCode, 502);
  assert.ok(!failed.body.includes('secret detail'));
});

test('a payment from the mobile app returns to the page that opens the app', async () => {
  stripe = () => Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
  for (const [app, platform, page] of [[true, 'avto', 'https://carcommerce.net/app-placilo'], [false, 'avto', 'https://carcommerce.net/drazba'], [true, 'navtika', '/drazba']] as const) {
    clean();
    set({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' });
    database = (name) => name === 'begin_auction_checkout' ? { ...checkout, platform } : true;
    const res = await call('POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee', app });
    assert.equal(res.statusCode, 200);
    const sent = calls.find(c => c.host === 'api.stripe.com')!;
    assert.ok(sent.body.success_url.endsWith(`${page}?id=${id}&placilo=uspeh`), sent.body.success_url);
    assert.ok(sent.body.cancel_url.endsWith(`${page}?id=${id}&placilo=preklic`), sent.body.cancel_url);
  }
  assert.equal((await call('POST', `/api/auctions/${id}/pay`, { flow: 'listing_fee', app: 'yes' })).statusCode, 400);
});

const sign = (body: string, secret = 'whsec_x', at = Math.floor(Date.now() / 1000)) => `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;
const event = (over: object = {}, type = 'checkout.session.completed', object: object = {}) => JSON.stringify({ id: 'evt_1', type, livemode: false, ...over,
  data: { object: { id: 'cs_test_1', payment_intent: 'pi_1', payment_status: 'paid', amount_total: 4999, currency: 'eur', metadata: { kind: 'auction_payment', paymentId: payment }, ...object } } });
const hook = (payload: string, signature = sign(payload)) => app.inject({ method: 'POST', url: '/webhooks/stripe', payload, headers: { 'content-type': 'application/json', 'stripe-signature': signature } });

test('only a fresh, correctly signed event reaches the database', async () => {
  clean();
  assert.equal((await hook(event())).statusCode, 503);
  set({ STRIPE_WEBHOOK_SECRET: 'whsec_x' });
  const body = event();
  assert.equal((await hook(body, sign(body, 'whsec_other'))).statusCode, 401);
  assert.equal((await hook(body, sign(body, 'whsec_x', Math.floor(Date.now() / 1000) - 301))).statusCode, 401);
  assert.equal((await hook(body.replace('4999', '1'), sign(body))).statusCode, 401);
  assert.equal((await hook(body, '')).statusCode, 401);
  assert.equal(calls.length, 0);

  database = () => 'paid';
  assert.equal((await hook(body)).statusCode, 200);
  assert.deepEqual([calls[0].path, calls[0].body], ['/rest/v1/rpc/confirm_auction_payment', { p_event: 'evt_1', p_type: 'checkout.session.completed', p_payment: payment, p_session: 'cs_test_1', p_intent: 'pi_1', p_amount_cents: 4999, p_currency: 'eur' }]);
  // Two signatures while the secret is rotated.
  assert.equal((await hook(body, `${sign(body, 'whsec_old')},${sign(body).split(',')[1]}`)).statusCode, 200);
});

test('unpaid, foreign and live events change nothing; a database fault asks for a retry', async () => {
  clean();
  set({ STRIPE_WEBHOOK_SECRET: 'whsec_x' });
  for (const body of [event({ livemode: true }), event({}, undefined, { payment_status: 'unpaid' }), event({}, undefined, { metadata: { kind: 'other' } }), event({}, 'payment_intent.succeeded')]) {
    assert.equal((await hook(body)).statusCode, 200);
  }
  assert.equal(calls.length, 0);
  database = () => 'mismatch';
  assert.equal((await hook(event())).statusCode, 200);
  database = () => Response.json({ code: 'XX000', message: 'down' }, { status: 500 });
  assert.equal((await hook(event())).statusCode, 500);
  database = () => null;
  await hook(event({}, 'checkout.session.expired'));
  assert.equal(calls.at(-1)!.path, '/rest/v1/rpc/release_auction_checkout');
  await hook(event({}, 'charge.refunded', { refunded: true }));
  assert.deepEqual(calls.at(-1)!.body, { p_event: 'evt_1', p_intent: 'pi_1' });
});

const queued = (over: object = {}) => ({ id: 1, ticket: payment, kind: 'winner', platform: 'avto', auction_id: id, title: 'Avto <img src=x onerror=1>', recipient: 'owner@example.test', unsubscribe: null, payload: { amount: 1350, premium: 40.5 }, ...over });
const log = { info() {}, warn() {} };
const delivery = async (items: object[]) => {
  calls.length = 0;
  database = (name) => name === 'claim_auction_mail' ? items : true;
  await sendAuctionMail(log);
  return { mails: calls.filter(c => c.host === 'api.brevo.com').map(c => c.body), results: calls.filter(c => c.path.endsWith('finish_auction_mail')).map(c => c.body.p_result) };
};

test('outside production mail goes only to the allowlist', async () => {
  clean();
  assert.deepEqual(await delivery([queued()]), { mails: [], results: ['skipped'] });
  set({ AUCTION_EMAIL_ALLOWLIST: 'someone@example.test, Owner@example.test' });
  const { mails, results } = await delivery([queued(), queued({ id: 2, recipient: 'other@example.test' }), queued({ id: 3, recipient: null })]);
  assert.deepEqual(results, ['sent', 'skipped', 'skipped']);
  assert.deepEqual(mails.map(m => m.to[0].email), ['owner@example.test']);
  assert.match(mails[0].subject, /^\[TEST\]/);
  assert.ok(!mails[0].htmlContent.includes('<img'));
  assert.match(mails[0].htmlContent, /1350,00\s€/);
  assert.equal(mayReceive('x@example.test', ''), false);
});

test('a refusal is retried, silence is not, and nothing is claimed without a provider', async () => {
  clean();
  set({ AUCTION_EMAIL_ALLOWLIST: 'owner@example.test' });
  mail = () => Response.json({}, { status: 400 });
  assert.deepEqual((await delivery([queued()])).results, ['retry']);
  mail = () => { throw new Error('timeout'); };
  assert.deepEqual((await delivery([queued()])).results, ['uncertain']);
  mail = () => Response.json({});
  assert.deepEqual((await delivery([queued()])).results, ['uncertain']);
  mail = () => Response.json({ messageId: 'fixture' });
  const key = env.BREVO_API_KEY;
  set({ BREVO_API_KEY: undefined });
  await delivery([queued()]);
  assert.equal(calls.length, 0);
  set({ BREVO_API_KEY: key });
});

test('every message has a text, escapes the title and links to its own portal', () => {
  for (const kind of ['outbid', 'threshold', 'ending', 'winner', 'sold', 'unsold', 'listing_fee', 'premium_paid', 'cancelled', 'digest']) {
    const built = auctionMail(queued({ kind, platform: 'navtika', unsubscribe: payment, payload: { ends_at: '2026-12-24T10:00:00Z', items: [{ id, title: '<b>x</b>', price: 1000 }] } }) as never)!;
    assert.ok(built.html.includes('https://navtika.carcommerce.net/drazb'), kind);
    assert.ok(!/<img|<b>|undefined|NaN/.test(built.html), kind);
    assert.match(built.subject, /MojaNavtika/);
  }
  assert.equal(auctionMail(queued({ kind: 'other' }) as never), null);
});

test('the scheduled run closes auctions and then sends mail', async () => {
  clean();
  database = (name) => name === 'run_auction_jobs' ? { closed: 2, failed: 0 } : [];
  const res = await call('POST', '/internal/cron/close-auctions', undefined, { 'x-cron-secret': 'fixture-cron' });
  assert.deepEqual(res.json(), { ok: true, closed: 2, failed: 0, sent: 0 });
  assert.deepEqual(calls.map(c => c.path.split('/').at(-1)), ['run_auction_jobs', 'claim_auction_mail']);
  assert.equal((await call('POST', '/internal/cron/close-auctions', undefined, {})).statusCode, 401);
});
