import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { ZodError } from 'zod';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', CRON_SECRET: 'fixture-cron', BREVO_API_KEY: 'fixture', PORTAL_URL_AVTO: 'https://portal.example.test', STRIPE_SECRET_KEY: '' });
const userId = '55555555-2222-4333-a444-555555555555';
const other = '66666666-2222-4333-a444-555555555555';
const alertId = '33333333-2222-4333-a444-555555555555';
const token = '44444444-2222-4333-a444-555555555555';
const uuid = (n: number) => `77777777-2222-4333-a444-${String(n).padStart(12, '0')}`;

const golf = (n: number, changes: Record<string, unknown> = {}) => ({
  id: uuid(n), owner_id: other, platform: 'avto', item_type: 'vehicle', status: 'active', title: `Volkswagen Golf ${n}`,
  description: 'Opis', brand: 'Volkswagen', model: 'Golf', year: 2019, price: 9900,
  data: { category: 'avto', fuel: 'Dizel', transmission: 'Ročni', mileageKm: 85000 }, ...changes,
});

// Every outgoing call lands here; an unexpected host fails the test.
const calls: { name: string; body: any; query: URLSearchParams }[] = [];
let database: (name: string, args: any, query: URLSearchParams) => unknown = () => null;
let mail: () => Response = () => Response.json({ messageId: 'fixture' });
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const body = JSON.parse(String(init?.body ?? '') || 'null');
  if (url.hostname === 'api.brevo.com') {
    calls.push({ name: 'mail', body, query: url.searchParams });
    return mail();
  }
  assert.equal(url.hostname, 'fixture.supabase.co');
  const name = url.pathname.split('/').at(-1)!;
  calls.push({ name, body, query: url.searchParams });
  const result = database(name, body, url.searchParams);
  return result instanceof Response ? result : Response.json(result ?? null);
};

const { env } = await import('../src/config/env.js');
const { searchAlertRoutes } = await import('../src/routes/searchAlerts.js');
const { alertQuery, hasAlertFilter, alertMatcher } = await import('../src/search/matcher.gen.js');
const { compareListings, matchingListings } = await import('../src/lib/searchAlerts.js');
const { alertMail, sendSearchAlertMail } = await import('../src/lib/searchAlertMail.js');
const { startSearchAlertJobs } = await import('../src/lib/searchAlertJobs.js');

const app = Fastify();
app.setErrorHandler((error, _req, reply) => {
  const status = error instanceof ZodError ? 400 : (error as { statusCode?: number }).statusCode ?? 500;
  return reply.code(status).send({ error: status < 500 ? (error as Error).message : 'fault' });
});
app.decorateRequest('user', null);
app.addHook('onRequest', async (req) => { if (req.headers.authorization) req.user = { id: userId, email: 'buyer@example.test', isAnonymous: false }; });
app.decorate('requireAuth', async (req, reply) => { if (!req.user) reply.code(401).send({ error: 'Authentication required' }); });
await app.register(searchAlertRoutes, { prefix: '/api' });
test.after(() => app.close());

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = (method: Method, url: string, payload?: object, signedIn = true) =>
  app.inject({ method, url: '/api/search-alerts' + url, payload, headers: signedIn ? { authorization: 'fixture' } : {} });
const log = { info: () => {}, warn: () => {} };
const clean = (listings: object[] = []) => {
  calls.length = 0;
  mail = () => Response.json({ messageId: 'fixture' });
  database = (name) => (name === 'listings' ? listings : null);
  Object.assign(env, { SEARCH_ALERTS_ENABLED: true, AUCTION_EMAIL_ALLOWLIST: 'buyer@example.test' });
};
const called = (name: string) => calls.filter((c) => c.name === name);

const matches = (query: string, listing = golf(1)) => alertMatcher(query)(listing as never);

test('an alert finds what the results page finds', () => {
  assert.ok(matches('cat=avto&make=Volkswagen&model=Golf&priceTo=10000&fuel=Dizel'));
  assert.ok(matches('cat=avto&make=VW'), 'the same make under its short name');
  assert.ok(!matches('cat=moto&make=Volkswagen'));
  assert.ok(!matches('cat=avto&make=Volkswagen&priceTo=9000'));
  assert.ok(!matches('cat=avto&make=Volkswagen&fuel=Bencin'));
  assert.ok(!matches('cat=avto&make=Volkswagen&mileageTo=50000'));
  assert.ok(matches('cat=avto&make=Volkswagen&transmission=Ro%C4%8Dni&yearFrom=2018'));
  assert.ok(!matches('cat=avto&make=Volkswagen', golf(1, { data: { category: 'avto', isRental: true } })), 'rentals are not for sale');
  assert.ok(!matches('cat=avto&make=Volkswagen', golf(1, { data: { category: 'avto', entryType: 'auction' } })), 'nor are auctions');
});

test('a cheaper listing starts to match, and a sale price counts', () => {
  const query = 'cat=avto&priceTo=9000';
  assert.ok(!matches(query, golf(1)));
  assert.ok(matches(query, golf(1, { price: 8900 })));
  assert.ok(matches(query, golf(1, { data: { category: 'avto', salePriceEur: 8500 } })));
});

test('a search is kept without its order and needs a filter', () => {
  assert.equal(alertQuery('cat=avto&make=BMW&sort=price-asc&seller=x&advanced=1'), 'cat=avto&make=BMW');
  assert.ok(!hasAlertFilter('cat=avto&sort=year-desc&showNoPrice=true&vehicles=%5B%5D'));
  assert.ok(hasAlertFilter('cat=avto&damaged=exclude'));
  assert.ok(hasAlertFilter('cat=avto&excludedVehicles=' + encodeURIComponent('[{"make":"BMW"}]')));
});

test('a new alert marks what is listed already as seen', async () => {
  clean([golf(1), golf(2, { price: 20000 })]);
  database = (name) => (name === 'listings' ? [golf(1), golf(2, { price: 20000 })] : name === 'save_search_alert' ? { id: alertId } : null);
  const response = await call('POST', '', { name: ' Golf ', query: 'cat=avto&make=Volkswagen&priceTo=10000&sort=price-asc' });
  assert.equal(response.statusCode, 201);
  assert.deepEqual(called('save_search_alert')[0]!.body, {
    p_user: userId, p_platform: 'avto', p_id: null, p_name: 'Golf', p_query: 'cat=avto&make=Volkswagen&priceTo=10000', p_active: null, p_seen: [uuid(1)],
  });
  assert.equal(called('listings')[0]!.query.get('platform'), 'eq.avto');
});

test('an alert without a filter or a name is refused', async () => {
  clean();
  const empty = await call('POST', '', { name: 'Vse', query: 'cat=avto&sort=price-asc' });
  assert.equal(empty.statusCode, 400);
  assert.match(empty.json().error, /vsaj en filter/);
  assert.equal((await call('POST', '', { name: '  ', query: 'cat=avto&make=BMW' })).statusCode, 400);
  assert.equal((await call('POST', '', { name: 'a\nb', query: 'cat=avto&make=BMW' })).statusCode, 400);
  assert.equal(called('save_search_alert').length, 0);
});

test('the limit of the database reaches the buyer', async () => {
  clean();
  database = (name) => (name === 'listings' ? [] : Response.json({ code: 'PT409', message: 'Imate lahko največ 10 obvestil.' }, { status: 409 }));
  const response = await call('POST', '', { name: 'Golf', query: 'cat=avto&make=BMW' });
  assert.equal(response.statusCode, 409);
  assert.match(response.json().error, /največ 10/);
});

test('renaming or pausing reads no listings; new filters and a restart do', async () => {
  const current = { id: alertId, name: 'Golf', query: 'cat=avto&make=Volkswagen', active: true };
  const change = async (values: object, active = true) => {
    clean();
    database = (name) => (name === 'list_search_alerts' ? [{ ...current, active }] : name === 'listings' ? [golf(1)] : { id: alertId });
    assert.equal((await call('PUT', '/' + alertId, values)).statusCode, 200);
    return called('save_search_alert')[0]!.body;
  };
  assert.equal((await change({ name: 'Drugo' })).p_seen, null);
  assert.equal((await change({ active: false })).p_seen, null);
  assert.equal((await change({ active: true })).p_seen, null, 'already on');
  assert.deepEqual((await change({ active: true }, false)).p_seen, [uuid(1)]);
  assert.deepEqual((await change({ query: 'cat=avto&priceTo=10000' })).p_seen, [uuid(1)]);
  assert.equal(called('listings').length, 1);
  clean();
  database = () => [];
  assert.equal((await call('PUT', '/' + alertId, { name: 'x' })).statusCode, 404);
});

test('with the switch off the alerts are hidden, unsubscribing still works', async () => {
  clean();
  env.SEARCH_ALERTS_ENABLED = false;
  assert.deepEqual((await call('GET', '/config', undefined, false)).json(), { enabled: false });
  assert.equal((await call('GET', '')).statusCode, 404);
  assert.equal((await call('POST', '', { name: 'Golf', query: 'cat=avto&make=BMW' })).statusCode, 404);
  assert.equal((await call('POST', '/unsubscribe', { token }, false)).statusCode, 200);
  assert.deepEqual(called('stop_search_alert')[0]!.body, { p_token: token });
  assert.equal(calls.length, 1);
  assert.equal(startSearchAlertJobs(app), false);
});

test('only a signed-in buyer sees their alerts', async () => {
  clean();
  assert.equal((await call('GET', '', undefined, false)).statusCode, 401);
  database = () => [];
  assert.equal((await call('GET', '')).statusCode, 200);
  assert.equal((await call('DELETE', '/' + alertId)).statusCode, 204);
  assert.deepEqual(called('delete_search_alert')[0]!.body, { p_user: userId, p_id: alertId });
});

test('every waiting listing is compared with every alert, except the buyer own', async () => {
  clean();
  database = (name) => {
    if (name === 'pending_alert_listings') return [
      { mark: 1, listing: golf(1) }, { mark: 2, listing: golf(2, { price: 20000 }) }, { mark: 3, listing: golf(3, { owner_id: userId }) },
    ];
    if (name === 'active_search_alerts') return [{ id: alertId, user_id: userId, query: 'cat=avto&make=Volkswagen&priceTo=10000' }];
    return 1;
  };
  assert.equal(await compareListings(log), 1);
  assert.deepEqual(called('finish_alert_listings')[0]!.body, {
    p_listings: [{ id: uuid(1), mark: 1 }, { id: uuid(2), mark: 2 }, { id: uuid(3), mark: 3 }],
    p_matches: [{ alert_id: alertId, listing_id: uuid(1) }],
  });
});

test('all listings are read in pages', async () => {
  const pages = [Array.from({ length: 500 }, (_, i) => golf(i)), [golf(500)]];
  clean();
  database = () => pages.shift() ?? [];
  assert.equal((await matchingListings('cat=avto&make=Volkswagen')).length, 501);
  assert.equal(called('listings')[1]!.query.get('id'), 'gt.' + uuid(499));
});

const item = (n: number, changes: Record<string, unknown> = {}) =>
  ({ id: uuid(n), title: `Golf <${n}>`, year: 2019, price: 9900, sale_price: null, call_for_price: null, mileage: '85000', ...changes });
const due = (items = [item(1)], recipient: string | null = 'buyer@example.test') =>
  ({ ticket: 'ticket', recipient, alerts: [{ name: 'Golf "do 10"', query: 'cat=avto&make=Volkswagen', token, items }] });

test('the message lists the matches with links and a way out', () => {
  const { subject, html } = alertMail(due([item(1), item(2, { call_for_price: 'true' }), item(3, { sale_price: '8500' })]));
  assert.equal(subject, '[TEST] CarCommerce: Novi oglasi za »Golf "do 10"«');
  assert.ok(html.includes(`href="https://portal.example.test/oglas?id=${uuid(1)}"`));
  assert.ok(html.includes(`href="https://portal.example.test/oglasi?odjavaObvestila=${token}"`));
  assert.ok(html.includes('href="https://portal.example.test/oglasi?cat=avto&#38;make=Volkswagen"'));
  assert.ok(html.includes('Golf &#60;1&#62;'), 'titles are written as text');
  assert.ok(html.includes('Golf &#34;do 10&#34;'));
  // Slovene groups the thousands from five digits on.
  assert.match(html, /9900\s€ · 2019 · 85\.000 km/);
  assert.match(html, /Cena po dogovoru/);
  assert.match(html, /8500\s€/);
  assert.ok(alertMail(due(Array.from({ length: 13 }, (_, i) => item(i)))).html.includes('In še 3.'));
});

test('outside production only listed addresses get mail, and results are recorded', async () => {
  const send = async (claimed: object[]) => {
    clean();
    database = (name) => (name === 'claim_alert_mail' ? claimed : true);
    await sendSearchAlertMail(log);
    return called('finish_alert_mail').map((c) => c.body.p_result);
  };
  assert.deepEqual(await send([due()]), ['sent']);
  assert.equal(called('mail')[0]!.body.to[0].email, 'buyer@example.test');
  assert.deepEqual(await send([due([item(1)], 'someone@example.test')]), ['skipped']);
  assert.deepEqual(await send([due([item(1)], null)]), ['skipped']);
  assert.equal(called('mail').length, 0);
});

test('a refused message is tried again, one without an answer is not', async () => {
  for (const [answer, result] of [
    [() => new Response('no', { status: 500 }), 'retry'],
    [() => { throw new Error('offline'); }, 'uncertain'],
  ] as const) {
    clean();
    database = (name) => (name === 'claim_alert_mail' ? [due()] : true);
    mail = answer;
    await sendSearchAlertMail(log);
    assert.equal(called('finish_alert_mail')[0]!.body.p_result, result);
  }
});
