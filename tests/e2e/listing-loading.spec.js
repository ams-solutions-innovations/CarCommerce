import { test, expect } from '@playwright/test';

// Saved listings and result cards must stay cheap to load as accounts grow.
const uid = '11111111-1111-4111-8111-111111111111';
const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'design@example.com', user_metadata: { display_name: 'Testni uporabnik' }, app_metadata: { provider: 'email' }, created_at: '2026-01-01T00:00:00Z' };
const id = i => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const photo = '/brand/autohub/19b2696b50d78da5a5d7dfa453e67ce0.webp';
const rows = Array.from({ length: 13 }, (_, i) => ({
    id: id(i), owner_id: uid, brand: 'Toyota', model: 'RAV4', title: `Toyota RAV4 ${i}`, price: 20000 + i, year: 2020,
    platform: 'avto', status: 'active', item_type: 'vehicle', created_at: '2026-10-13T08:00:00Z',
    data: { category: 'avto', images: { exterior: Array.from({ length: 5 }, (_, k) => `${photo}?car=${i}&photo=${k}`) } },
}));

/** Answers like the database: honours id filters and refuses a list holding an ID that is not a UUID. */
async function fixture(page, { saved, feed = [] }) {
    const byId = [], api = [];
    const cards = saved.map(listingId => ({ listingId, column: 'interesting', vote: null, note: '' }));
    const prefs = {
        favourites: saved.map(listingId => ({ listingId, title: `Shranjeno ${listingId}`, priceEur: 1 })),
        autohubCollections: { version: 1, folders: [], notes: {}, boards: [{ id: 'board', name: 'Naslednji avto', cards }] },
    };
    await page.route(/supabase\.co/, route => {
        const url = new URL(route.request().url());
        let json = [];
        if (url.pathname === '/auth/v1/user') json = user;
        if (url.pathname === '/rest/v1/profiles') json = { id: uid, prefs, updated_at: '2026-10-13T10:00:00Z' };
        if (url.pathname === '/rest/v1/listings') {
            const filter = url.searchParams.get('id');
            if (!filter) json = feed;
            else {
                byId.push(filter);
                const ids = filter.replace(/^in\.\(|\)$/g, '').replaceAll('"', '').split(',');
                if (ids.some(value => !/^[0-9a-f-]{36}$/.test(value))) return route.fulfill({ status: 400, json: { code: '22P02', message: 'invalid input syntax for type uuid' } });
                json = rows.filter(row => ids.includes(row.id));
            }
        }
        return route.fulfill({ json });
    });
    await page.route(/\/api\/listings\//, route => {
        if (route.request().method() === 'GET') api.push(route.request().url());
        return route.fulfill({ status: 404, json: { error: 'Not found' } });
    });
    await page.addInitScript(({ user }) => {
        const encode = value => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
        const exp = Math.floor(Date.now() / 1000) + 3600;
        localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp })}.fixture`, refresh_token: 'fixture', expires_at: exp, expires_in: 3600, token_type: 'bearer', user }));
        localStorage.setItem('avto_lang', 'sl');
    }, { user });
    return { byId, api };
}

test('a board loads all its older listings with one request', async ({ page }) => {
    const { byId, api } = await fixture(page, { saved: rows.map(row => row.id) });
    await page.goto('/oglasne-deske?board=board');
    await expect(page.locator('.ah-board-car')).toHaveCount(13);
    await expect(page.locator('.ah-board-car').last()).toContainText('Toyota RAV4 12');
    await expect(page.locator('.ah-refresh-warning')).toHaveCount(0);
    expect(byId).toHaveLength(1);
    expect(api).toHaveLength(0);
});

test('a removed listing and an ID in an old format do not hide the others', async ({ page }) => {
    await fixture(page, { saved: [id(0), 'stari-zapis', id(99), id(1)] });
    await page.goto('/oglasne-deske?board=board');
    await expect(page.locator('.ah-board-car')).toHaveCount(4);
    await expect(page.locator('.ah-board-car').nth(0)).toContainText('Toyota RAV4 0');
    await expect(page.locator('.ah-board-car').nth(1)).toContainText('Shranjeno stari-zapis');
    await expect(page.locator('.ah-board-car').nth(2)).toContainText(`Shranjeno ${id(99)}`);
    await expect(page.locator('.ah-board-car').nth(3)).toContainText('Toyota RAV4 1');
    await expect(page.locator('.ah-refresh-warning')).toBeVisible();
});

test('profile favourites are read with one request', async ({ page }) => {
    const { byId, api } = await fixture(page, { saved: rows.map(row => row.id) });
    await page.goto('/profil?tab=favourites');
    await expect(page.locator('.ah-profile-listing')).toHaveCount(13);
    expect(byId.filter(value => value.includes(id(12)))).toHaveLength(1);
    expect(api).toHaveLength(0);
});

test('a listing opens straight from the database and a missing one is reported', async ({ page }) => {
    const { api } = await fixture(page, { saved: [] });
    await page.goto(`/oglas?id=${id(3)}`);
    await expect(page.locator('#listingPage h1').first()).toContainText('RAV4');
    expect(api).toHaveLength(0);
    for (const missing of [id(77), 'ni-oglas']) {
        await page.goto(`/oglas?id=${missing}`);
        await expect(page.locator('#galleryMainImg')).toHaveCount(0);
        await expect(page.locator('#listingPage')).toContainText(/ne obstaja|ni mogoče najti|ni najden|ni bil najden/i);
    }
});

test('cards download only the visible photo until the gallery is used', async ({ page }) => {
    const photos = new Set();
    page.on('request', request => { if (/photo=/.test(request.url())) photos.add(new URL(request.url()).search); });
    await fixture(page, { saved: [], feed: rows });
    await page.goto('/oglasi');
    const gallery = page.locator('#carListingsContainer .card-gallery-wrapper').first();
    await expect(gallery.locator('img').first()).toHaveJSProperty('complete', true);
    await page.waitForLoadState('networkidle');
    expect(photos.size).toBeGreaterThan(0);
    expect([...photos].filter(search => !search.endsWith('photo=0'))).toEqual([]);

    await gallery.hover();
    await gallery.locator('.card-gallery-next').click();
    await expect(gallery.locator('.card-gallery-dot').nth(1)).toHaveClass(/active/);
    await expect.poll(() => gallery.locator('.card-gallery-scroll img').nth(1).evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('#carListingsContainer .card-gallery-wrapper').last().locator('img[data-src]')).toHaveCount(4);
});
