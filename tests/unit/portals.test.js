import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../infra/portals/index.js';

test('redirects keep callbacks, query strings and double slashes on the canonical host', async () => {
  for (const [source, target] of [
    ['http://www.carcommerce.net', 'https://carcommerce.net'],
    ['https://www.carcommerce.net', 'https://carcommerce.net'],
    ['http://carcommerce.net', 'https://carcommerce.net'],
    ['http://navtika.carcommerce.net', 'https://navtika.carcommerce.net'],
  ]) {
    for (const path of ['/ponastavi-geslo?next=%2Fprofil', '//example.org/?id=1']) {
      const response = await worker.fetch(new Request(source + path), {});
      assert.equal(response.status, 308);
      assert.equal(response.headers.get('location'), target + path);
    }
  }
});

test('each canonical HTTPS request goes unchanged to its own assets', async () => {
  for (const host of ['carcommerce.net', 'navtika.carcommerce.net']) {
    const request = new Request('https://' + host + '/oglas?id=abc');
    const asset = new Response('portal');
    const ASSETS = { fetch(input) { assert.equal(input, request); return asset; } };
    assert.equal(await worker.fetch(request, { ASSETS }), asset);
  }
});
