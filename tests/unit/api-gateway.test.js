import assert from 'node:assert/strict';
import test from 'node:test';
import gateway from '../../infra/api-gateway/worker.mjs';

test('only the API domain and published paths are routed', async () => {
  for (const url of ['https://outside.invalid/api/listings', 'https://api.carcommerce.net/internal/dependencies',
    'https://api.carcommerce.net//outside.invalid/api/listings']) {
    assert.equal((await gateway.fetch(new Request(url))).status, 404);
  }
  const redirect = await gateway.fetch(new Request('http://api.carcommerce.net/readyz'));
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('location'), 'https://api.carcommerce.net/readyz');
});

test('gateway streams bytes to Railway, preserves CORS and replaces forwarded headers', async t => {
  const origin = 'https://ams-solutions-innovations.github.io';
  const body = '{"action":"test"}';
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://carcommerce-production.up.railway.app/api/uploads/image?x=a%2Fb');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.headers.get('authorization'), 'Bearer test');
    assert.equal(init.headers.has('x-forwarded-for'), false);
    assert.equal(init.headers.get('x-cc-ip'), '192.0.2.1');
    assert.equal(init.headers.get('x-cc-gateway'), 'secret');
    assert.equal(init.headers.has('x-cron-secret'), false);
    assert.equal(await new Response(init.body).text(), body);
    return new Response('limited', { status: 429, headers: { 'Retry-After': '4', 'Access-Control-Allow-Origin': origin } });
  });
  const result = await gateway.fetch(new Request('https://api.carcommerce.net/api/uploads/image?x=a%2Fb', {
    method: 'POST', body, headers: {
      origin, authorization: 'Bearer test', 'cf-connecting-ip': '192.0.2.1',
      'x-cc-ip':'192.0.2.2', 'x-cc-gateway':'bad', 'x-forwarded-for': '192.0.2.2', 'x-cron-secret': 'test',
    },
  }), {GATEWAY_SECRET:'secret'});
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(result.status, 429);
  assert.equal(result.headers.get('access-control-allow-origin'), origin);
  assert.equal(result.headers.get('retry-after'), '4');
  assert.match(result.headers.get('cache-control'), /no-store/);
  assert.equal(await result.text(), 'limited');
});
