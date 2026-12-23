import test from 'node:test';
import assert from 'node:assert/strict';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', CRON_SECRET: 'fixture-cron' });
const { createImporter, importer } = await import('../src/catalog/run.js');
const { CatalogRefusal } = await import('../src/catalog/store.js');
const { parsePrice, parseGtin, parseStock, parseTire, parseSeason, normalizeProduct } = await import('../src/catalog/normalize.js');
const { classifyPart, PART_RULES } = await import('../src/catalog/partRules.js');
const { parseRobots } = await import('../src/catalog/robots.js');
const { readFeed } = await import('../src/catalog/feed.js');
const { readProductPage } = await import('../src/catalog/jsonld.js');
const { retryTime, internet } = await import('../src/catalog/fetcher.js');
const { isPrivateIp } = await import('../src/lib/ssrf.js');
type Item = import('../src/catalog/types.js').CatalogItem;

// A shop on this computer. "DNS" gives public addresses, the connection goes to the fixture.
type Handler = (req: IncomingMessage, res: ServerResponse) => void;
async function shop(t: test.TestContext, pages: Record<string, string | Buffer | Handler>, dns: Record<string, string> = {}) {
  const requests: { path: string; host: string; headers: http.IncomingHttpHeaders; at: number }[] = [];
  let open = 0, parallel = 0;
  const server = http.createServer((req, res) => {
    requests.push({ path: req.url!, host: req.headers.host!, headers: req.headers, at: Date.now() });
    parallel = Math.max(parallel, ++open);
    res.on('close', () => { open--; });
    const page = pages[req.url!];
    if (page === undefined) { res.statusCode = 404; res.end(); }
    else if (typeof page === 'function') page(req, res);
    else res.end(page);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const network = {
    resolve: async (host: string) => [{ address: dns[host] ?? '93.184.216.34', family: 4 }],
    request: (url: URL, _address: unknown, headers: Record<string, string>, signal: AbortSignal) => new Promise<IncomingMessage>((done, fail) => {
      http.get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path: url.pathname + url.search, headers: { ...headers, Host: url.host }, signal, agent: false }, done).on('error', fail);
    }),
  };
  return { network, requests, parallel: () => parallel };
}

// The rules of the database functions that matter to the server.
function database(source: Record<string, unknown>) {
  const state = { approved: true, running: null as string | null, offers: new Map<string, Item>(), seen: new Set<string>(), finished: [] as Record<string, any>[], heartbeats: 0 };
  let runs = 0;
  const block = () => (state.approved ? null : 'not_approved');
  const store = {
    due: async () => (state.finished.length ? [] : ['source']),
    start: async (_id: string, trigger: string) => {
      if (block()) throw new CatalogRefusal(block()!);
      if (state.running) throw new CatalogRefusal('running');
      if (trigger !== 'preview') { state.running = `run-${++runs}`; state.seen.clear(); }
      return { runId: state.running, sourceId: 'source', domain: 'shop.test', name: 'Shop', kind: 'feed', sourceUrl: 'https://www.shop.test/feed.xml', urlContains: '', category: 'oboje',
        vehicleCategory: 'avto', useImages: false, maxItems: 1000, maxPages: 100, delayMs: 0, ...source };
    },
    heartbeat: async () => { state.heartbeats++; return block(); },
    save: async (_run: string, items: Item[]) => {
      if (block()) throw new CatalogRefusal(block()!);
      for (const item of items) { state.offers.set(item.externalId, item); state.seen.add(item.externalId); }
      return { created: items.length, matched: 0, updated: 0 };
    },
    finish: async (_run: string, status: string, error: string | null, counters: object, retryAt: Date | null) => {
      if (status === 'ok') for (const id of state.offers.keys()) if (!state.seen.has(id)) state.offers.delete(id);
      state.running = null;
      state.finished.push({ status, error, counters, retryAt });
      return { status, error, removed: 0 };
    },
    expire: async () => 0,
  };
  return { state, store: store as any };
}
async function run(site: Awaited<ReturnType<typeof shop>>, db: ReturnType<typeof database>) {
  const jobs = createImporter({ store: db.store, network: site.network as any, log: () => {} });
  await jobs.start('source', 'admin');
  await jobs.idle();
  return db.state.finished.at(-1)!;
}

const feedItem = (id: string, title: string, price: string, more = '') => `<item><g:id>${id}</g:id><g:title>${title}</g:title><g:link>https://www.shop.test/p/${id}</g:link><g:price>${price}</g:price>${more}</item>`;
const feed = (...items: string[]) => `<?xml version="1.0"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Shop</title>${items.join('')}</channel></rss>`;
const tyre = feedItem('t1', '<![CDATA[Michelin Primacy 4 205/55 R16 91V letna]]>', '89.90 EUR', '<g:brand>Michelin</g:brand><g:gtin>4006381333931</g:gtin><g:availability>in_stock</g:availability><g:shipping><g:price>5 EUR</g:price></g:shipping>');
const pads = feedItem('p1', 'Zavorne ploščice spredaj', '45,50 EUR', '<g:brand>Bosch</g:brand><g:mpn>0 986 494 104</g:mpn><g:availability>out of stock</g:availability>');

test('product feed is read once, politely, and turned into checked items', async (t) => {
  const site = await shop(t, { '/robots.txt': 'User-agent: *\nDisallow: /cart', '/feed.xml': (_req, res) => { res.setHeader('content-encoding', 'gzip'); res.end(gzipSync(feed(tyre, pads, feedItem('x', 'Dolarski filter olja', '10 USD'), feedItem('z', 'Zastonj filter olja', '0 EUR')))); } });
  const db = database({});
  const result = await run(site, db);
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.counters, { found: 4, saved: 2, created: 2, matched: 0, updated: 0, pages: 2, skipped: { not_eur: 1, bad_price: 1 } });
  const item = db.state.offers.get('t1')!;
  assert.equal(item.price, 89.9);
  assert.equal(item.inStock, true);
  assert.deepEqual(item.attributes, { gtin: '4006381333931', size: '205/55 R16', width: 205, aspect: 55, rim: 16, loadIndex: '91', speedRating: 'V', season: 'letne' });
  assert.deepEqual(db.state.offers.get('p1')!.attributes, { oemNumber: '0 986 494 104', partGroup: 'zavore', partType: 'ploscice' });
  assert.equal(db.state.offers.get('p1')!.inStock, false);
  assert.deepEqual(site.requests.map((r) => r.path), ['/robots.txt', '/feed.xml']);
  assert.equal(site.requests[1]!.headers.cookie, undefined);
  assert.match(site.requests[1]!.headers['user-agent']!, /^CarcommerceBot\/1\.0 \([^@]*\)$/);
});

const productPage = (name: string, price: number, more: object = {}) => `<html><head><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList' }, { '@type': 'Product', name, sku: name.replace(/\W/g, ''), brand: { '@type': 'Brand', name: 'Bosch' }, offers: { '@type': 'Offer', price, priceCurrency: 'EUR', availability: 'https://schema.org/InStock' }, ...more }] })}</script></head></html>`;
const urls = (...paths: string[]) => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => `<url><loc>${p.startsWith('http') ? p : 'https://www.shop.test' + p}</loc></url>`).join('')}</urlset>`;
const sitemapSource = { kind: 'sitemap', sourceUrl: 'https://www.shop.test/sitemap.xml', category: 'deli' };

test('sitemap index and schema.org pages; robots.txt and foreign hosts are respected', async (t) => {
  const site = await shop(t, {
    '/robots.txt': 'User-agent: CarcommerceBot\nDisallow: /private/*.html$\n\nUser-agent: *\nDisallow: /',
    '/sitemap.xml': '<sitemapindex><sitemap><loc>https://www.shop.test/products.xml.gz</loc></sitemap><sitemap><loc>https://other.test/x.xml</loc></sitemap></sitemapindex>',
    '/products.xml.gz': gzipSync(urls('/a', '/b', '/category', '/private/c.html', '/gone', 'https://other.test/d', 'http://www.shop.test/e')),
    '/a': productPage('Alternator A', 120), '/b': productPage('Zaganjalnik B', 80), '/category': '<html></html>', '/private/c.html': productPage('Skrito', 1),
  });
  const db = database(sitemapSource);
  const result = await run(site, db);
  assert.equal(result.status, 'ok');
  assert.deepEqual([...db.state.offers.values()].map((i) => [i.title, i.price, i.url, i.attributes.partType]), [['Alternator A', 120, 'https://www.shop.test/a', 'alternator'], ['Zaganjalnik B', 80, 'https://www.shop.test/b', 'zaganjalnik']]);
  assert.deepEqual(result.counters.skipped, { no_product: 1, robots: 1, gone: 1 });
  assert.ok(!site.requests.some((r) => r.path.startsWith('/private') || r.host !== 'www.shop.test'));
  assert.equal(site.parallel(), 1);
});

test('robots.txt that forbids or cannot be read stops the import', async (t) => {
  for (const robots of ['User-agent: *\nDisallow: /', ((_req, res) => { res.statusCode = 500; res.end(); }) as Handler]) {
    const site = await shop(t, { '/robots.txt': robots, '/feed.xml': feed(tyre) });
    const result = await run(site, database({}));
    assert.equal(result.status, 'failed');
    assert.match(result.error, /robots\.txt/);
    assert.ok(!site.requests.some((r) => r.path === '/feed.xml'));
  }
});

test('redirects to another domain or a private address are refused', async (t) => {
  const to = (location: string): Handler => (_req, res) => { res.statusCode = 302; res.setHeader('location', location); res.end(); };
  for (const [location, expected] of [['https://169.254.169.254/latest', /drugo domeno/], ['http://www.shop.test/feed2.xml', /drugo domeno/], ['https://evil.test/', /drugo domeno/], ['https://internal.shop.test/feed2.xml', /javni strežnik/]] as const) {
    const site = await shop(t, { '/feed.xml': to(location), '/feed2.xml': feed(tyre), '/latest': 'secret' }, { 'internal.shop.test': '10.0.0.5' });
    const db = database({});
    const result = await run(site, db);
    assert.equal(result.status, 'failed', location);
    assert.match(result.error, expected);
    assert.deepEqual(new Set(site.requests.map((r) => r.path)), new Set(['/robots.txt', '/feed.xml']));
  }
  const allowed = await shop(t, { '/feed.xml': to('https://cdn.shop.test/feed2.xml'), '/feed2.xml': feed(tyre) });
  assert.equal((await run(allowed, database({}))).status, 'ok');
});

test('the real connection never opens a private address', async () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '255.255.255.255', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::']) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['93.184.216.34', '193.2.1.66', '2a00:1450:4001:81c::200e']) assert.ok(!isPrivateIp(ip), ip);
  const db = database({});
  const jobs = createImporter({ store: db.store, network: { ...internet, resolve: async () => [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }] }, log: () => {} });
  await jobs.start('source', 'admin');
  await jobs.idle();
  assert.match(db.state.finished[0]!.error, /javni strežnik/);
});

test('an approval withdrawn during the run stops it before the next request', async (t) => {
  const db = database(sitemapSource);
  const site = await shop(t, { '/sitemap.xml': urls('/a', '/b'), '/a': (_req, res) => { db.state.approved = false; res.end(productPage('Alternator A', 120)); }, '/b': productPage('B', 1) });
  const result = await run(site, db);
  assert.equal(result.status, 'stopped');
  assert.match(result.error, /ni odobren/);
  assert.ok(!site.requests.some((r) => r.path === '/b'));
  assert.equal(db.state.offers.size, 0);
  await assert.rejects(createImporter({ store: db.store, network: site.network as any }).start('source', 'admin'), { statusCode: 409 });
});

test('failed and partial runs keep earlier offers, a complete run removes them', async (t) => {
  const pages: Record<string, string | Handler> = { '/feed.xml': feed(tyre, pads) };
  const site = await shop(t, pages);
  const db = database({});
  await run(site, db);
  assert.equal(db.state.offers.size, 2);
  const cut = feed(tyre, pads);
  for (const [page, status] of [
    [((_q, r) => { r.statusCode = 500; r.end(); }) as Handler, 'failed'], [cut.slice(0, cut.indexOf('</item>') + 20), 'failed'],
    [((_q, r) => { r.setHeader('content-length', '99999'); r.write(feed(tyre)); setTimeout(() => r.destroy(), 20); }) as Handler, 'failed'],
    ['<!DOCTYPE x [<!ENTITY a "b">]>' + feed(tyre), 'failed'], ['<html><body>Prijava</body></html>', 'failed'],
  ] as const) {
    pages['/feed.xml'] = page as string;
    assert.equal((await run(site, db)).status, status);
    assert.equal(db.state.offers.size, 2);
  }
  pages['/feed.xml'] = feed(tyre);
  assert.equal((await run(site, db)).status, 'ok');
  assert.deepEqual([...db.state.offers.keys()], ['t1']);

  const map = database(sitemapSource);
  const shopPages: Record<string, string | Handler> = { '/sitemap.xml': urls('/a', '/b'), '/a': productPage('Alternator A', 120), '/b': productPage('Alternator B', 80) };
  const pagesSite = await shop(t, shopPages);
  await run(pagesSite, map);
  shopPages['/b'] = (_q, r) => { r.statusCode = 502; r.end(); };
  const partial = await run(pagesSite, map);
  assert.equal(partial.status, 'partial');
  assert.equal(map.state.offers.size, 2);
});

test('limits: truncated list is partial, oversized download fails, compressed bomb is cut off', async (t) => {
  const db = database({ maxItems: 1 });
  const site = await shop(t, { '/feed.xml': feed(tyre, pads) });
  assert.equal((await run(site, db)).status, 'partial');
  const bomb = await shop(t, { '/feed.xml': (_q, r) => { r.setHeader('content-encoding', 'gzip'); r.end(gzipSync(Buffer.alloc(70 * 1024 * 1024))); } });
  assert.match((await run(bomb, database({}))).error, /prevelika/);
});

test('429 and 403 stop at once and remember when to come back', async (t) => {
  for (const [status, header] of [[429, '120'], [403, undefined], [503, '3600']] as const) {
    const site = await shop(t, { '/sitemap.xml': urls('/a', '/b'), '/a': (_q, r) => { r.statusCode = status; if (header) r.setHeader('retry-after', header); r.end(); } });
    const result = await run(site, database(sitemapSource));
    assert.equal(result.status, 'stopped');
    assert.ok(Math.abs(result.retryAt.getTime() - Date.now() - Number(header ?? 3600) * 1000) < 5000);
    assert.ok(!site.requests.some((r) => r.path === '/b'));
  }
  assert.equal(retryTime('Wed, 21 Oct 2026 07:28:00 GMT', Date.parse('2026-10-21T07:00:00Z')).toISOString(), '2026-10-21T07:28:00.000Z');
});

test('one run per source, a pause between requests, and a preview that saves nothing', async (t) => {
  let release = () => {};
  const site = await shop(t, { '/feed.xml': (_q, r) => { release = () => r.end(feed(tyre, pads)); setTimeout(release, 300); } });
  const db = database({ delayMs: 150 });
  const jobs = createImporter({ store: db.store, network: site.network as any, log: () => {} });
  await jobs.start('source', 'admin');
  await assert.rejects(jobs.start('source', 'admin'), { message: 'Zajem za ta vir že poteka.' });
  await assert.rejects(jobs.preview('source'), { statusCode: 409 });
  assert.equal(await Promise.all([jobs.runDue(), jobs.runDue()]).then(([a, b]) => a + b), 0);
  await jobs.idle();
  assert.ok(site.requests[1]!.at - site.requests[0]!.at >= 140);
  db.state.offers.clear();
  const preview = await jobs.preview('source');
  assert.deepEqual(preview.items.map((i) => i.externalId), ['t1', 'p1']);
  assert.equal(db.state.offers.size, 0);
  assert.equal(db.state.finished.length, 1);
});

test('shutting down marks the run as interrupted', async (t) => {
  const site = await shop(t, { '/feed.xml': () => {} });
  const db = database({});
  const jobs = createImporter({ store: db.store, network: site.network as any, log: () => {} });
  await jobs.start('source', 'admin');
  while (site.requests.length < 2) await new Promise((done) => setTimeout(done, 10));
  await jobs.close();
  assert.equal(db.state.finished[0]!.status, 'interrupted');
});

test('prices are exact or refused', () => {
  const eur = (value: string, currency?: string) => { const r = parsePrice(value, currency); return typeof r === 'object' ? r?.amount : r; };
  for (const [text, amount] of [['89.90 EUR', 89.9], ['89,90 €', 89.9], ['EUR 1.234,50', 1234.5], ['1,234.50 EUR', 1234.5], ['1 234,50 €', 1234.5], ['89.900000 EUR', 89.9], ['120 EUR', 120], ['1.234.567 EUR', 1234567]] as const) assert.equal(eur(text), amount, text);
  for (const text of ['1.234 EUR', 'od 89 EUR', '-5 EUR', '89.90.10 EUR', '', 'NaN EUR', '1e3 EUR', '12,34,56 EUR']) assert.equal(eur(text) ?? null, null, text);
  assert.equal(eur('89.90'), 'currency');
  assert.equal(eur('89.90', 'EUR'), 89.9);
  assert.equal(eur('89.90 USD'), 'currency');
  assert.equal(eur('89.90 EUR', 'USD'), 'currency');
});

test('stock, product numbers, sizes and seasons', () => {
  assert.deepEqual(['https://schema.org/InStock', 'na zalogi', '12', 'OutOfStock', 'ni na zalogi', '0', 'preorder', undefined].map(parseStock), [true, true, true, false, false, false, null, null]);
  assert.equal(parseGtin('4006381333931'), '4006381333931');
  assert.equal(parseGtin('4006381333932'), null);
  assert.equal(parseTire('Continental VanContact 225/65R16C 112/110R')!.size, '225/65 R16C');
  assert.equal(parseTire('Continental VanContact 225/65R16C 112/110R')!.loadIndex, '112/110');
  assert.equal(parseTire('Pirelli 120/70 ZR17 58W')!.rim, 17);
  assert.equal(parseTire('Filter 123/45'), null);
  assert.equal(parseSeason('Continental WinterContact TS870'), 'zimske');
  assert.equal(parseSeason('Celoletna guma'), 'celoletne');
  assert.equal(parseSeason('Zimske in letne gume'), null);
});

test('type is decided only when certain', () => {
  const source = { domain: 'shop.test', category: 'oboje', vehicleCategory: 'avto', useImages: false } as any;
  const kind = (title: string, category = 'oboje') => { const r = normalizeProduct({ id: '1', title, price: '50 EUR', url: 'https://shop.test/1' }, { ...source, category }); return 'item' in r ? r.item.itemType : r.skipped; };
  assert.equal(kind('Letna guma 205/55 R16'), 'tire');
  assert.equal(kind('Snežne verige 205/55 R16'), 'part');
  assert.equal(kind('Snežne verige 205/55 R16', 'gume'), 'not_tire');
  assert.equal(kind('Zimska guma Nokian'), 'unclear_type');
  assert.equal(kind('Letna guma 205/55 R16', 'deli'), 'not_part');
  const image = normalizeProduct({ title: 'Alternator', price: '50 EUR', url: 'https://shop.test/1', image: 'https://cdn.test/a.jpg' }, { ...source, useImages: true });
  assert.equal('item' in image && image.item.imageUrl, 'https://cdn.test/a.jpg');
});

test('every assigned part group and type exists in the portal taxonomy', async () => {
  // @ts-expect-error The portal file is plain JavaScript.
  const { getPartTypes } = await import('../../src/data/partTypes.js');
  for (const [vehicle, rules] of Object.entries(PART_RULES)) for (const [, group, type] of rules) assert.ok(getPartTypes(vehicle, group).some((t: { value: string }) => t.value === type), `${vehicle} ${group} ${type}`);
  assert.deepEqual(classifyPart('avto', 'senzor obrabe zavornih ploscic'), {});
  assert.deepEqual(classifyPart('avto', 'zavorni diski in zavorne ploscice komplet'), { partGroup: 'zavore' });
});

test('robots.txt precedence, wildcards and delay', () => {
  const robots = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: a\nUser-agent: CarcommerceBot\nCrawl-delay: 3\nDisallow: /p\nAllow: /p/ok\nDisallow: /*?sort=\nDisallow: /*.pdf$', 'CarcommerceBot');
  assert.deepEqual(['/', '/p/1', '/p/ok/2', '/c?sort=1', '/a.pdf', '/a.pdf?x'].map(robots.allowed), [true, false, true, false, false, true]);
  assert.equal(robots.crawlDelayMs, 3000);
});

test('CSV feed and unclear structured data', () => {
  const csv = readFeed('\uFEFFid;title;price;link;brand\r\n1;"Filter; ""olja""";12,50 EUR;https://shop.test/1;Bosch\r\n2;manjka\r\n', 10);
  assert.equal(csv.products[0]!.title, 'Filter; "olja"');
  assert.equal(csv.products[0]!.price, '12,50 EUR');
  assert.equal(csv.products[1]!.title, undefined);
  const page = new URL('https://shop.test/a');
  const read = (data: object) => readProductPage(`<script type="application/ld+json">${JSON.stringify(data)}</script>`, page);
  const offer = (price: number) => ({ '@type': 'Offer', price, priceCurrency: 'EUR' });
  assert.equal(read([{ '@type': 'Product', name: 'A', offers: offer(1) }, { '@type': 'Product', name: 'B', offers: offer(2) }]), null);
  assert.equal(read([{ '@type': 'Product', name: 'A', url: '/a', offers: offer(1) }, { '@type': 'Product', name: 'B', url: '/b', offers: offer(2) }])!.name, undefined);
  assert.equal(read([{ '@type': 'Product', name: 'A', url: '/a', offers: offer(1) }, { '@type': 'Product', name: 'B', url: '/b', offers: offer(2) }])!.title, 'A');
  assert.equal(read({ '@type': 'Product', name: 'A', offers: [offer(1), offer(2)] })!.price, undefined);
  assert.equal(read({ '@type': 'Product', name: 'A', offers: { '@type': 'AggregateOffer', lowPrice: 1, highPrice: 9, priceCurrency: 'EUR' } })!.price, undefined);
});

test('admin and cron endpoints: closed by default, admin only, then a run in the background', async (t) => {
  const Fastify = (await import('fastify')).default;
  const { catalogRoutes } = await import('../src/routes/catalog.js');
  const { internalRoutes } = await import('../src/routes/internal.js');
  const { quotaStore } = await import('../src/lib/abuse.js');
  const { supabaseAdmin } = await import('../src/lib/supabase.js');
  const { env } = await import('../src/config/env.js');
  t.mock.method(quotaStore, 'run', async () => 0);
  const audits: any[] = [];
  t.mock.method(supabaseAdmin, 'rpc', async (_name: string, args: unknown) => { audits.push(args); return { error: null }; });
  const started: string[] = [];
  t.mock.method(importer, 'start', async (id: string) => { started.push(id); return 'run-1'; });
  const due = t.mock.method(importer, 'runDue', async () => 1);
  const app = Fastify();
  app.decorate('requireAdmin', async (req: any, reply: any) => { if (req.headers.authorization !== 'admin') return reply.code(403).send({ error: 'Admin only' }); req.user = { id: 'admin' }; });
  await app.register(catalogRoutes, { prefix: '/api' });
  await app.register(internalRoutes, { prefix: '/internal' });
  const url = '/api/admin/scrape/11111111-1111-4111-8111-111111111111', headers = { authorization: 'admin' };
  assert.equal(env.CATALOG_IMPORT_ENABLED, false);
  assert.equal((await app.inject({ method: 'POST', url })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url, headers })).statusCode, 409);
  assert.deepEqual((await app.inject({ url: '/api/admin/scrape', headers })).json(), { enabled: false });
  assert.equal((await app.inject({ method: 'POST', url: '/internal/cron/scrape-catalog' })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: 'POST', url: '/internal/cron/scrape-catalog', headers: { 'x-cron-secret': 'fixture-cron' } })).json(), { ok: true, enabled: false });
  assert.equal(due.mock.callCount(), 0);
  env.CATALOG_IMPORT_ENABLED = true;
  t.after(() => { env.CATALOG_IMPORT_ENABLED = false; });
  const response = await app.inject({ method: 'POST', url, headers });
  assert.equal(response.statusCode, 202);
  assert.deepEqual(response.json(), { runId: 'run-1' });
  assert.equal(audits[0].p_action, 'catalog.run');
  assert.equal(audits[0].p_actor, 'admin');
  assert.equal((await app.inject({ method: 'POST', url: '/internal/cron/scrape-catalog', headers: { 'x-cron-secret': 'fixture-cron' } })).statusCode, 202);
  assert.equal(due.mock.callCount(), 1);
  await app.close();
});
