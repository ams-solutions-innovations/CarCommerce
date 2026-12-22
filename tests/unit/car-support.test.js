import { test } from 'node:test';
import assert from 'node:assert/strict';
import { support, sitemap } from '../../infra/portals/car.js';

test('contact only acknowledges a successful private write', async () => {
  const request = (origin = 'https://carcommerce.net') => new Request(origin + '/api/support', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'content-length': '120' },
    body: JSON.stringify({ email: 'test@example.invalid', message: 'Test request', topic: 'report', website: '' }),
  });
  const env = { SUPPORT_LIMIT: { limit: () => ({ success: true }) } };
  assert.equal((await support(request('https://example.invalid'), env)).status, 403);
  assert.equal((await support(request(), env)).status, 503);
  let saved;
  env.CC_SUPPORT = { put: (...args) => { saved = args; } };
  const result = await support(request(), env);
  assert.equal(result.status, 201);
  assert.equal((await result.json()).id, saved[0]);
  assert.equal(saved[2].expirationTtl, 2592000);
  env.SUPPORT_LIMIT.limit = () => ({ success: false });
  assert.equal((await support(request(), env)).status, 429);
});

test('sitemap excludes sold cars and fails closed on upstream errors', async () => {
  const car = { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', platform: 'avto', item_type: 'vehicle', status: 'active' };
  const items = [car, { ...car, id: 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee', status: 'sold' }];
  const xml = await (await sitemap((url, options) => {
    assert.equal(options.redirect, 'manual');
    return Response.json({ items, total: 2 });
  })).text();
  assert.ok(xml.includes(car.id));
  assert.ok(!xml.includes(items[1].id));
  assert.equal((await sitemap(() => Response.error())).status, 503);
});
import { outsidePilot } from '../../src/carPilot.js';

test('pilot keeps private sales, contact and account recovery available', () => {
  for (const path of ['/kontakt', '/oglasi', '/oglas', '/novi-oglas', '/ponastavi-geslo', '/admin'])
    assert.equal(outsidePilot(path), false);
  for (const path of ['/b2b/zaloga', '/drazbe', '/drazba', '/iskanje-najem', '/avtohise'])
    assert.equal(outsidePilot(path), true);
});

test('support mail announces the case without visitor data and never blocks the answer', async t => {
  const request = () => new Request('https://carcommerce.net/api/support', {
    method: 'POST', headers: { origin: 'https://carcommerce.net', 'content-type': 'application/json', 'content-length': '120' },
    body: JSON.stringify({ email: 'visitor@example.invalid', message: 'Private message text', topic: 'privacy', website: '' }),
  });
  const env = { SUPPORT_LIMIT: { limit: () => ({ success: true }) }, CC_SUPPORT: { put() {} }, BREVO_API_KEY: 'fixture' };
  const sent = [], pending = [], errors = [];
  const ctx = { waitUntil: work => pending.push(work) };
  t.mock.method(console, 'error', entry => errors.push(entry));
  t.mock.method(globalThis, 'fetch', async (url, options) => { sent.push({ url, options }); return new Response('{}', { status: 201 }); });
  const { id } = await (await support(request(), env, ctx)).json();
  await Promise.all(pending);
  assert.equal(sent[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.match(sent[0].options.body, new RegExp(id));
  assert.doesNotMatch(sent[0].options.body, /visitor@example|Private message/);
  assert.equal(errors.length, 0);

  globalThis.fetch.mock.mockImplementation(async () => { throw Error('offline'); });
  assert.equal((await support(request(), env, ctx)).status, 201);
  delete env.BREVO_API_KEY;
  assert.equal((await support(request(), env, ctx)).status, 201);
  await Promise.all(pending);
  assert.deepEqual(errors.map(entry => entry.event), ['support_notification_failed', 'support_notification_failed']);
});
