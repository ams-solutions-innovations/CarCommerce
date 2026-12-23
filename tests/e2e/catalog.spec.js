import { test, expect as baseExpect } from '@playwright/test';

test.describe.configure({ mode: 'parallel' });
// The first page load can take longer than 5 s when several browsers run at once.
const expect = baseExpect.configure({ timeout: 15_000 });
// Only necessary cookies, so the banner does not cover the page.
const consent = JSON.stringify({ version: '2026-11', necessary: true });
const attack = '"><img src=x onerror="window.__xss=1">';
const uid = '22222222-2222-4222-8222-222222222222';
const hoursAgo = hours => new Date(Date.now() - hours * 3600_000).toISOString();
const offer = (shop, price, hours, more = {}) => ({ shop, domain: 'trgovina.example', price, currency: 'EUR', url: 'https://www.trgovina.example/' + price, inStock: true, lastSeenAt: hoursAgo(hours), sourceId: 'source-1', ...more });
const product = (id, more = {}) => ({ id, item_type: 'tire', vehicle_category: 'avto', status: 'active', ingest_source: 'import', locked: false, title: 'Letna guma ' + id, brand: 'Michelin', image_url: '',
  attributes: { size: '205/55 R16', width: 205, aspect: 55, rim: 16, season: 'letne', loadIndex: '91', speedRating: 'V' }, offers: [offer('Trgovina Ena', 89.9, 0)], lowest_price: 89.9, offer_count: 1,
  created_at: hoursAgo(48), updated_at: hoursAgo(1), ...more });
const compared = product('primerjava', { title: 'Michelin Primacy 4 205/55 R16 91V', offers: [
  offer('Trgovina Ena', 92.5, 0), offer('Trgovina Dve' + attack, 89.9, 30), offer('Zastarela trgovina', 10, 24 * 8), offer('Brez zaloge', 80, 1, { inStock: false }),
  offer('Nevaren naslov', 95, 1, { url: 'http://www.trgovina.example/x' }), { shop: 'Ročni vnos', domain: 'rocno.example', price: 99, url: 'https://rocno.example/1', inStock: true }] });

/** A small stand-in for the database: applies the filters this page sends. */
async function site(page, { products = [], facets = null, dark = false, lang = 'sl' } = {}) {
  const queries = [];
  await page.addInitScript(({ dark, lang, consent }) => { localStorage.setItem('avto_cookie_consent', consent); localStorage.setItem('avto_lang', lang); localStorage.setItem('theme', dark ? 'dark' : 'light'); }, { dark, lang, consent });
  await page.route(/cdn\.jsdelivr\.net|unpkg\.com/, r => r.abort());
  await page.route(/supabase\.co/, async r => {
    const url = new URL(r.request().url()), q = url.searchParams;
    if (url.pathname.endsWith('/rpc/catalog_facets')) return r.fulfill({ json: facets || [] });
    if (!url.pathname.endsWith('/parts_catalog')) return r.fulfill({ json: [] });
    if (q.get('id')) { const found = products.find(p => 'eq.' + p.id === q.get('id')); return found ? r.fulfill({ json: found }) : r.fulfill({ status: 406, json: { message: 'missing' } }); }
    queries.push(Object.fromEntries(q));
    const rows = products.filter(p => (!q.get('item_type') || 'eq.' + p.item_type === q.get('item_type')) && (!q.get('vehicle_category') || 'eq.' + p.vehicle_category === q.get('vehicle_category'))
      && (!q.get('tire_width') || 'eq.' + p.attributes.width === q.get('tire_width')) && (!q.get('attributes->>partGroup') || 'eq.' + p.attributes.partGroup === q.get('attributes->>partGroup')));
    const shown = rows.slice(0, Number(q.get('limit')) || 1000);
    return r.fulfill({ json: shown, headers: { 'content-range': `0-${shown.length - 1}/${rows.length}`, 'access-control-expose-headers': 'Content-Range' } });
  });
  return queries;
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const shot = (page, name) => page.screenshot({ path: `scratch/catalog-qa/${name}.png`, fullPage: true });

test('a large catalogue is filtered, counted and paged in the database', async ({ page }) => {
  const products = Array.from({ length: 1234 }, (_, i) => product('g' + i));
  const facets = { counts: [{ itemType: 'tire', group: '', type: '', count: 1234 }, { itemType: 'part', group: 'zavore', type: 'ploscice', count: 2 }], brands: [{ itemType: 'tire', brand: 'Neznana znamka' }], maxPrice: 300 };
  const queries = await site(page, { products, facets });
  await page.goto('/gume-in-deli');
  await expect(page.locator('.ah-product-card')).toHaveCount(9);
  await expect(page.locator('[data-result-count]')).toHaveText('1234 izdelkov');
  await expect(page.locator('[data-product-category="zavore"] small')).toHaveText('2 izdelka');
  await expect(page.locator('.ah-product-source').first()).toHaveText('1 ponudba');
  expect(queries[0]).toMatchObject({ limit: '9', status: 'eq.active', or: '(ingest_source.eq.manual,offer_count.gt.0)' });
  await page.locator('[data-products-more]').click();
  await expect(page.locator('.ah-product-card')).toHaveCount(18);
  await page.locator('[data-products-query]').pressSequentially('prim 205/55');
  await expect.poll(() => queries.at(-1).search_text).toBeTruthy();
  await expect(page.locator('[data-products-query]')).toBeFocused();
  await page.locator('[data-reset-products]').first().click();
  await page.locator('.ah-parts-hero [data-filter="width"]').focus();
  await page.locator('.ah-parts-hero [data-filter="width"]').selectOption('225');
  await expect(page.getByRole('heading', { name: 'Ni izdelkov za izbrane filtre' })).toBeVisible();
  await expect(page.locator('.ah-parts-hero [data-filter="width"]')).toBeFocused();
  expect(queries.at(-1).tire_width).toBe('eq.225');
});

test('an empty catalogue explains itself instead of showing sample products', async ({ page }) => {
  await site(page);
  await page.goto('/gume-in-deli');
  await expect(page.getByRole('heading', { name: 'Tu še ni izdelkov' })).toBeVisible();
  await expect(page.locator('.ah-product-card')).toHaveCount(0);
  await expect(page.locator('.ah-parts-errors')).toBeHidden();
  await expect(page.locator('[data-products-more]')).toBeHidden();
});

test('product page shows current offers with the time of the last check and safe links', async ({ page }) => {
  await site(page, { products: [compared, product('podobna')] });
  await page.goto('/katalog?id=primerjava');
  await expect(page.locator('.ah-catalog-price-heading strong')).toContainText('89,90');
  const rows = page.locator('[data-offer-row]');
  await expect(rows).toHaveCount(5);
  await expect(rows.last()).toContainText('Brez zaloge');
  await expect(page.locator('#catalog-root')).not.toContainText('Zastarela trgovina');
  await expect(rows.filter({ hasText: 'Trgovina Ena' })).toContainText(/Preverjeno danes ob \d\d:\d\d/);
  await expect(rows.filter({ hasText: 'Trgovina Dve' })).toContainText(/Preverjeno (včeraj|\d+\. \d+\. \d{4}) ob \d\d:\d\d/);
  await expect(rows.filter({ hasText: 'Ročni vnos' })).not.toContainText('Preverjeno');
  await expect(rows.filter({ hasText: 'Brez zaloge' }).locator('a')).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Nevaren naslov' }).locator('a')).toHaveCount(0);
  const link = rows.filter({ hasText: 'Trgovina Ena' }).getByRole('link');
  await expect(link).toHaveAttribute('rel', 'noopener nofollow sponsored');
  await expect(link).toHaveAttribute('href', 'https://www.trgovina.example/92.5');
  await expect(page.locator('.ah-related-products .ah-product-card')).toHaveCount(1);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('a product whose offers expired says so and does not keep the old price', async ({ page }) => {
  await site(page, { products: [product('stara', { offers: [offer('Trgovina Ena', 50, 24 * 9)], lowest_price: 50 })] });
  await page.goto('/katalog?id=stara');
  await expect(page.locator('.ah-catalog-price-heading strong')).toContainText('Cena ni objavljena');
  await expect(page.locator('.ah-offers-panel')).toContainText('Trenutno ni ponudb.');
  await expect(page.locator('[data-compare-offers]')).toHaveCount(0);
});

for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) for (const dark of [false, true]) test(`layout ${width} ${dark ? 'dark' : 'light'}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const part = product('del', { item_type: 'part', title: 'Zavorne ploščice spredaj', brand: 'Bosch', attributes: { partGroup: 'zavore', partType: 'ploscice', oemNumber: '0986494104' } });
  await site(page, { dark, products: [compared, ...Array.from({ length: 11 }, (_, i) => product('g' + i)), part] });
  for (const [path, ready, name] of [['/gume-in-deli', '.ah-product-card', 'seznam'], ['/katalog?id=primerjava', '[data-offer-row]', 'guma'], ['/katalog?id=del', '[data-offer-row]', 'del']]) {
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeVisible();
    expect(await noOverflow(page), path).toBe(true);
    await shot(page, `${name}-${width}-${dark ? 'temno' : 'svetlo'}`);
  }
});

// ── Administration ───────────────────────────────────────────────────────────
async function admin(page, { enabled = true, sources, runs = [], products = [] }) {
  const calls = [];
  const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'qa@example.invalid', email_confirmed_at: hoursAgo(1), user_metadata: { display_name: 'QA', terms_accepted_at: hoursAgo(1) } };
  await page.addInitScript(({ user, consent }) => {
    localStorage.setItem('avto_cookie_consent', consent);
    const enc = x => btoa(JSON.stringify(x)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ user, expires_at: exp, expires_in: 3600, access_token: enc({ alg: 'HS256', typ: 'JWT' }) + '.' + enc({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp, aal: 'aal2' }) + '.fixture', refresh_token: 'fixture', token_type: 'bearer' }));
    localStorage.setItem('avto_lang', 'sl');
  }, { user, consent });
  await page.route(/cdn\.jsdelivr\.net|unpkg\.com/, r => r.abort());
  await page.route(/\/api\//, r => {
    const path = new URL(r.request().url()).pathname;
    if (path === '/api/admin/scrape') return r.fulfill({ json: { enabled } });
    if (path.startsWith('/api/admin/scrape/')) {
      calls.push(['api', path]);
      if (path.endsWith('/preview')) return r.fulfill({ json: { pages: 2, error: null, skipped: { not_eur: 3 }, items: [{ title: 'Guma ' + attack, brand: 'Michelin', price: 89.9, inStock: true, itemType: 'tire', attributes: { size: '205/55 R16' } }] } });
      runs.unshift({ id: 'r-new', source_id: sources[0].id, domain: sources[0].domain, trigger: 'manual', status: 'running', counters: {}, started_at: hoursAgo(0) });
      return r.fulfill({ status: 202, json: { runId: 'r-new' } });
    }
    return r.fulfill({ json: { blocks: [] } });
  });
  await page.route(/supabase\.co/, r => {
    const req = r.request(), path = new URL(req.url()).pathname, body = req.method() === 'GET' ? null : req.postDataJSON();
    const reply = json => r.fulfill({ json, headers: { 'content-range': '0-0/' + (json.length ?? 1), 'access-control-expose-headers': 'Content-Range' } });
    if (path === '/auth/v1/user') return reply(user);
    if (path.endsWith('/profiles')) return reply({ id: uid, is_admin: true, display_name: 'QA', prefs: { role: 'admin' } });
    if (path.endsWith('/rpc/manage_scraping_source')) {
      calls.push(['manage', body.p_action]);
      const source = sources.find(s => s.id === body.p_source);
      if (body.p_action === 'delete') sources.splice(sources.indexOf(source), 1); else source.approved = body.p_action === 'approve';
      return r.fulfill({ status: 204 });
    }
    if (path.endsWith('/scraping_runs')) return reply(runs);
    for (const [table, rows] of [['scraping_sources', sources], ['parts_catalog', products]]) if (path.endsWith('/' + table)) {
      if (!body) return reply(rows);
      calls.push([req.method(), table, body]);
      return reply(req.method() === 'POST' ? { id: 'new' } : [{ id: 'x' }]);
    }
    return reply([]);
  });
  await page.goto('/admin');
  await expect(page.locator('#adm-content')).toBeVisible();
  return calls;
}
const source = more => ({ id: 's1', domain: 'trgovina.example', name: 'Trgovina Ena', kind: 'feed', source_url: 'https://www.trgovina.example/izdelki.xml', url_contains: '', category: 'gume', vehicle_category: 'avto', permission_note: 'E-pošta z dne 1. 12. 2026',
  approved: false, status: 'active', max_items: 5000, max_pages: 500, delay_ms: 2000, use_images: false, last_counts: {}, ...more });

test('administrator approves a shop, tries it without saving, runs it and sees the history', async ({ page }) => {
  const runs = [{ id: 'r1', source_id: 's1', domain: 'trgovina.example', trigger: 'schedule', status: 'partial', error: 'Strani, ki jih ni bilo mogoče prebrati: 2.' + attack, counters: { saved: 40, created: 3, removed: 0, skipped: { bad_price: 4 } }, started_at: hoursAgo(20), finished_at: hoursAgo(19.9) }];
  const calls = await admin(page, { sources: [source({ last_run_status: 'partial', last_scraped_at: hoursAgo(20), last_counts: { saved: 40 } })], runs });
  await page.locator('[data-section=webscraping]').click();
  const row = page.locator('#ws-table-wrap tbody tr');
  await expect(row).toContainText('Ni odobreno');
  await expect(row.getByRole('button', { name: 'Zaženi zdaj' })).toBeDisabled();
  await expect(page.locator('#ws-runs-wrap')).toContainText('nejasna ali neverjetna cena: 4');
  await row.getByRole('button', { name: 'Odobri' }).click();
  await expect(page.locator('.adm-modal')).toContainText('pisno dovolila');
  await page.locator('#adm-modal-confirm').click();
  await expect(row).toContainText('Odobreno');
  await row.getByRole('button', { name: 'Preizkusi' }).click();
  await expect(page.locator('.adm-modal')).toContainText('89,90');
  await expect(page.locator('.adm-modal')).toContainText('cena ni v evrih: 3');
  await page.locator('#adm-modal-close').click();
  await row.getByRole('button', { name: 'Zaženi zdaj' }).click();
  await expect(row).toContainText('Poteka');
  await expect(row.getByRole('button', { name: 'Zaženi zdaj' })).toBeDisabled();
  expect(calls).toEqual([['manage', 'approve'], ['api', '/api/admin/scrape/s1/preview'], ['api', '/api/admin/scrape/s1']]);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('source form checks the address and a new address withdraws the approval first', async ({ page }) => {
  const calls = await admin(page, { enabled: false, sources: [source({ approved: true })] });
  await page.locator('[data-section=webscraping]').click();
  await expect(page.locator('#ws-server')).toContainText('izklopljen');
  await expect(page.locator('[data-run]')).toBeDisabled();
  await page.locator('[data-edit]').click();
  await expect(page.locator('#ws-pages')).toBeHidden();
  await page.locator('#ws-url').fill('https://drugje.example/x.xml');
  await page.locator('#adm-modal-confirm').click();
  await expect(page.getByText('Naslov vira mora biti na domeni trgovina.example.')).toBeVisible();
  expect(calls).toEqual([]);
  await page.locator('#ws-url').fill('https://www.trgovina.example/novo.xml');
  await page.locator('#adm-modal-confirm').click();
  await expect(page.locator('.adm-modal')).toHaveCount(0);
  expect(calls.map(c => c.slice(0, 2))).toEqual([['manage', 'revoke'], ['PATCH', 'scraping_sources']]);
  expect(calls[1][2]).toMatchObject({ source_url: 'https://www.trgovina.example/novo.xml', delay_ms: 2000 });
  expect(calls[1][2]).not.toHaveProperty('approved');
});

test('editing a product keeps hidden details and never sends collected offers back', async ({ page }) => {
  const calls = await admin(page, { sources: [], products: [product('p1', { offers: [offer('Trgovina Ena', 89.9, 1), { shop: 'Ročna', domain: 'r.example', price: 95, url: 'https://r.example/1', inStock: false }] })] });
  await page.locator('[data-section=catalog]').click();
  await expect(page.locator('#cat-table-wrap tbody tr')).toContainText('89,90');
  await page.locator('[data-edit]').click();
  await expect(page.locator('#cat-offers')).toHaveValue('Ročna | r.example | 95 | https://r.example/1');
  await page.locator('#cat-offers').fill('Ročna | r.example | 1.234 | https://r.example/1');
  await page.locator('#adm-modal-confirm').click();
  await expect(page.getByText('Preverite 1. ponudbo')).toBeVisible();
  await page.locator('#cat-offers').fill('Ročna | r.example | 94,50 | https://r.example/1');
  await page.locator('#adm-modal-confirm').click();
  await expect(page.locator('.adm-modal')).toHaveCount(0);
  expect(calls[0][2]).toMatchObject({ attributes: { loadIndex: '91', speedRating: 'V', width: 205, size: '205/55 R16' }, offers: [{ shop: 'Ročna', domain: 'r.example', price: 94.5, url: 'https://r.example/1', inStock: false }] });
});

for (const width of [1440, 768, 390]) test(`administration layout ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await admin(page, { sources: [source({ approved: true, last_run_status: 'ok', last_scraped_at: hoursAgo(3), last_counts: { saved: 812 } }), source({ id: 's2', domain: 'druga.example', name: '', source_url: '', kind: 'sitemap' })],
    runs: [{ id: 'r1', source_id: 's1', domain: 'trgovina.example', trigger: 'schedule', status: 'ok', counters: { saved: 812, created: 5, removed: 1, skipped: { not_eur: 2, bad_price: 1 } }, started_at: hoursAgo(3), finished_at: hoursAgo(2.98) }], products: [compared, product('p2', { ingest_source: 'manual', offers: [], lowest_price: null })] });
  for (const section of ['webscraping', 'catalog']) {
    await page.evaluate(name => window.__adminNav(name), section);
    await expect(page.locator('.adm-table tbody tr').first()).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    await expect(page.locator('#ws-add, #cat-add')).toBeInViewport({ ratio: 1 });
    await shot(page, `admin-${section}-${width}`);
    await page.locator('[data-edit]').first().click();
    await expect(page.locator('#adm-modal-confirm')).toBeInViewport();
    await page.screenshot({ path: `scratch/catalog-qa/admin-${section}-obrazec-${width}.png` });
    await page.locator('#adm-modal-close').click();
  }
});
