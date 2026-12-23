import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { listingResponse } from '../../infra/portals/index.js';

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

test('requests outside listing details keep their original path and query', async () => {
  for (const host of ['carcommerce.net', 'navtika.carcommerce.net']) {
    const request = new Request('https://' + host + '/oglasi?cat=avto');
    const asset = new Response('portal');
    const ASSETS = { fetch(input) { assert.equal(input, request); return asset; } };
    assert.equal(await worker.fetch(request, { ASSETS }), asset);
  }
});

test('a missing file is a 404 that is never stored, while real files and page views pass through', async () => {
  const shell = () => new Response('<html>', { headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=31536000, immutable' } });
  for (const host of ['carcommerce.net', 'navtika.carcommerce.net']) {
    for (const path of ['/assets/old-abc123.js', '/images/brand-logos/none.webp', '/icons/none.svg', '/brand/none.svg']) {
      const response = await worker.fetch(new Request('https://' + host + path), { ASSETS: { fetch: shell } });
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    const file = new Response('code', { headers: { 'content-type': 'text/javascript' } });
    assert.equal(await worker.fetch(new Request('https://' + host + '/assets/app-abc123.js'), { ASSETS: { fetch: () => file } }), file);
    const unchanged = new Response(null, { status: 304 });
    assert.equal(await worker.fetch(new Request('https://' + host + '/assets/app-abc123.js'), { ASSETS: { fetch: () => unchanged } }), unchanged);
    assert.equal((await worker.fetch(new Request('https://' + host + '/views/home.html'), { ASSETS: { fetch: shell } })).status, 200);
  }
});

const id = '21ada66a-ddd5-4243-9eb3-92852cf419da';
const assets = { fetch: () => new Response('<head><title>Portal</title><meta name="description" content="Home"></head><body>SPA</body>', {
  headers: { etag: 'shell', 'content-length': '1' },
}) };

test('shared URLs have a public canonical title and cover without private fields or request credentials', async () => {
  for (const [platform, host] of [['avto','carcommerce.net'], ['navtika','navtika.carcommerce.net']]) {
    const canonical = 'https://' + host + '/oglas?id=' + id;
    const request = new Request(canonical + '&from=private', { headers: { Authorization: 'secret' } });
    const res = await listingResponse(request, assets, (url, opts) => {
      assert.equal(url, 'https://api.carcommerce.net/api/listings/' + id);
      assert.equal(opts.headers, undefined);
      assert.equal(opts.redirect, 'manual');
      return Response.json({ id, platform, status:'active', title:'A <script> "$&"', price:99,
        images:['https://cdn.carcommerce.net/a','https://cdn.carcommerce.net/b?token=secret'],
        data:{coverIndex:1,contact:{phone:'secret'}} });
    });
    const html = await res.text();
    assert.equal(res.status,200);
    assert.ok(html.includes('rel="canonical" href="' + canonical + '"'));
    assert.match(html,/&lt;script&gt; &quot;\$&amp;&quot;/);
    assert.match(html,/og:image" content="https:\/\/cdn.carcommerce.net\/b"/);
    assert.doesNotMatch(html,/secret|private|<script>|Home/);
    assert.equal(res.headers.has('etag'),false);
  }
});

test('missing, sold, invalid and cross-portal links return 404, outages are retryable', async () => {
  const request = new Request('https://carcommerce.net/oglas?id=' + id);
  for (const response of [new Response('',{status:404}),
    Response.json({ id, status:'sold', platform:'avto' }),
    Response.json({ id, status:'active', platform:'navtika' })]) {
    const res = await listingResponse(request, assets, () => response);
    assert.equal(res.status,404);
    assert.equal(res.headers.get('x-robots-tag'),'noindex');
    assert.match(await res.text(), /SPA/);
  }
  const bad = await worker.fetch(new Request('https://carcommerce.net/oglas?id=bad'), { ASSETS: assets });
  assert.equal(bad.status,404);
  const retry = await listingResponse(request, assets, () => new Response('',{status:500}));
  assert.equal(retry.status,503);
  assert.equal(retry.headers.get('retry-after'),'60');
  const redirect = await listingResponse(request, assets, () => Response.redirect('https://example.org/'));
  assert.equal(redirect.status,503);
  const head = await listingResponse(new Request(request.url,{method:'HEAD'}), assets, () => Response.json({id,status:'active',platform:'avto'}));
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
});
