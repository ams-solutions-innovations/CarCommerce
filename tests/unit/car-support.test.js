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
