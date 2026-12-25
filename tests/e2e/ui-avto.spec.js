import { test, expect } from '@playwright/test';
import { businesses, mockBusinesses } from './businessFixtures.js';

const user = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'stranka@example.invalid', user_metadata: { full_name: 'Testna Stranka' } };
const listing = { id: 'ui-1', owner_id: 'seller', brand: 'Toyota', model: 'RAV4', title: 'Toyota RAV4', price: 23000, platform: 'avto', status: 'active', item_type: 'vehicle', year: 2019, created_at: '2026-10-13T08:00:00Z',
    data: { category: 'avto', mileageKm: 110000, powerKw: 131, fuel: 'Petrol', transmission: 'Avtomatski', images: { exterior: [], interior: [] } } };
const service = businesses[0];

async function open(page, { width = 1440, dark = false, signed = false, lang = 'sl', extra } = {}) {
    await page.setViewportSize({ width, height: 844 });
    await page.route(/cdn\.jsdelivr\.net|openstreetmap/, route => route.abort());
    await page.route(/supabase\.co/, route => {
        const path = new URL(route.request().url()).pathname;
        return route.fulfill({ json: path === '/auth/v1/user' ? user : path === '/rest/v1/profiles' ? { id: user.id, email: user.email, prefs: {} } : path === '/rest/v1/listings' ? [listing] : [] });
    });
    await page.route(/\/api\/listings\//, route => route.fulfill({ json: listing }));
    await mockBusinesses(page, { extra });
    await page.addInitScript(({ user, signed, dark, lang }) => {
        localStorage.setItem('avto_lang', lang);
        localStorage.setItem('avto_cookie_consent', JSON.stringify({ version: '2026-11', necessary: true, functional: true }));
        localStorage.setItem('theme', dark ? 'dark' : 'light');
        if (!signed) return;
        const encode = value => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
        const exp = Math.floor(Date.now() / 1000) + 3600;
        localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ user, expires_at: exp, expires_in: 3600, token_type: 'bearer', refresh_token: 'fixture', access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp })}.fixture` }));
        localStorage.setItem(`avto_vehicles_${user.id}`, JSON.stringify([{ id: 'v1', brand: 'Toyota', model: 'RAV4', year: 2020 }]));
    }, { user, signed, dark, lang });
}

// WCAG contrast of the text against the nearest painted background, translucent layers included.
const contrast = locator => locator.evaluate(el => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const rgba = color => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
    const over = (top, bottom) => [0, 1, 2].map(i => top[i] * top[3] + bottom[i] * (1 - top[3]));
    const layers = [];
    for (let node = el; node; node = node.parentElement) layers.push(rgba(getComputedStyle(node).backgroundColor));
    const background = layers.reverse().reduce((bottom, top) => over(top, bottom), [255, 255, 255]);
    const luminance = color => { const [r, g, b] = color.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const [a, b] = [luminance(over(rgba(getComputedStyle(el).color), background)), luminance(background)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
});
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

test('directory counts and ratings use Slovenian plurals and decimals', async ({ page }) => {
    await open(page, { width: 390 });
    await page.goto('/avtohise');
    await expect(page.locator('[data-result-count]')).toHaveText('4 rezultati');
    await expect(page.locator('.ah-business-card').first()).toContainText('4,7');
    await expect(page.locator('.ah-business-card').first()).toContainText('(3 ocene)');
    await page.goto('/avtohise?q=Servis+Ena');
    await expect(page.locator('[data-result-count]')).toHaveText('1 rezultat');
    // "Naroči se" is as large as its neighbour.
    const [profile, book] = await page.locator('.ah-business-card-actions a').evaluateAll(all => all.map(a => a.getBoundingClientRect().toJSON()));
    expect(profile.height).toBeGreaterThanOrEqual(44);
    expect(book.height).toBe(profile.height);
    expect(Math.abs(book.width - profile.width)).toBeLessThanOrEqual(4);
});

for (const width of [390, 320]) test(`business profile shows every tab at ${width}px and is readable in the dark theme`, async ({ page }) => {
    await open(page, { width, dark: true });
    await page.goto(`/poslovni-profil?id=${service.id}`);
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    const last = page.locator('.biz-tab-btn').last();
    await expect(last).toHaveText('O podjetju');
    const box = await last.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await fits(page);
    await page.locator('[data-tab="storitve"]').click();
    for (const text of ['.biz-info-item a', '.biz-tab-btn.active', '.biz-service-name', '.biz-service-price']) {
        expect(await contrast(page.locator(text).first()), text).toBeGreaterThanOrEqual(4.5);
    }
});

test('booking works by keyboard, fits a small phone and stays readable in the dark theme', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-03-01T09:10:00Z'));
    await open(page, { width: 320, dark: true, signed: true, extra: {
        bookings: () => ({ id: '99999999-9999-4999-8999-999999999999' }),
        businesses: request => request.headers().accept?.includes('vnd.pgrst.object') ? service : [service],
    } });
    await page.goto(`/booking?businessId=${service.id}`);
    const vehicle = page.getByRole('radio', { name: /Toyota RAV4/ });
    await vehicle.focus();
    await page.keyboard.press('Space');
    await expect(vehicle).toHaveAttribute('aria-checked', 'true');
    // Four segments of progress, all visible.
    await expect(page.locator('.booking-step-pill:visible')).toHaveCount(4);
    await page.locator('#wizardNext').click();
    // No total before a service is chosen; both buttons share one row.
    await expect(page.locator('.ah-booking-total')).toBeEmpty();
    await page.locator('[data-sid="svc-oil"]').click();
    await expect(page.locator('.ah-booking-total')).toHaveText('Skupaj od 49 €');
    const [back, next] = await page.locator('.booking-nav button').evaluateAll(all => all.map(b => b.getBoundingClientRect().y));
    expect(back).toBe(next);
    expect(await contrast(page.locator('.service-check-name').first())).toBeGreaterThanOrEqual(4.5);
    await page.locator('#wizardNext').click();
    await expect(page.getByRole('button', { name: 'Naslednji mesec' })).toBeVisible();
    await page.locator('[data-date="2027-03-08"]').click();
    await page.locator('[data-time="09:30"]').click();
    await page.locator('#addProposedSlotBtn').click();
    await page.locator('#wizardNext').click();
    for (const text of ['.confirm-line-label', '.confirm-line-price']) expect(await contrast(page.locator(text).first()), text).toBeGreaterThanOrEqual(4.5);
    await page.locator('#confirmBookingBtn').click();
    await expect(page.locator('.success-title')).toBeVisible();
    for (const text of ['.success-title', '.success-detail-val']) expect(await contrast(page.locator(text).first()), text).toBeGreaterThanOrEqual(4.5);
    expect(await page.locator('.booking-success').evaluate(el => [...el.querySelectorAll('*')].every(child => child.getBoundingClientRect().right <= innerWidth))).toBe(true);
    await fits(page);
});

test('booking errors link back to a page that exists', async ({ page }) => {
    await open(page, { signed: true });
    await page.goto('/booking');
    await expect(page.locator('#bookingBack')).toHaveAttribute('href', '/zemljevid');
});

test('a listing without photos has a neutral picture and Slovenian fuel', async ({ page }) => {
    await open(page);
    await page.goto('/oglas?id=ui-1');
    await expect(page.locator('.ah-listing-detail')).toContainText('Bencin');
    await expect(page.locator('.ah-listing-detail')).not.toContainText('Petrol');
    const picture = page.locator('.ah-listing-detail img[src*="car-placeholder"]').first();
    await expect(picture).toBeVisible();
    expect(await picture.evaluate(async img => { await img.decode(); return img.naturalWidth; })).toBeGreaterThan(0);
});

test('legal pages are readable in the dark theme and the phone footer in the light one', async ({ page }) => {
    await open(page, { width: 390, dark: true });
    await page.goto('/piskotki');
    for (const text of ['.legal-doc section p', '.legal-doc a', '.legal-effective']) expect(await contrast(page.locator(text).first()), text).toBeGreaterThanOrEqual(4.5);
    await page.evaluate(() => document.body.classList.remove('dark-mode'));
    await expect(page.locator('.ah-footer-toggle').first()).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('a saved dark theme does not fade in from the light one', async ({ page }) => {
    await open(page, { width: 390, dark: true });
    await page.addInitScript(() => {
        window.bodyFades = [];
        addEventListener('transitionrun', event => { if (event.target === document.body) window.bodyFades.push(event.propertyName); }, true);
    });
    await page.goto('/piskotki');
    await expect(page.locator('.legal-doc section p').first()).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    expect(await page.evaluate(() => window.bodyFades)).toEqual([]);
});

test('dashboard listings toolbar is labelled, readable and aligned', async ({ page }) => {
    await open(page, { signed: true, dark: true });
    await page.route(/supabase\.co\/rest\/v1\/listings/, route => route.fulfill({ json: [{ ...listing, owner_id: user.id }] }));
    await page.goto('/dashboard?tab=listings');
    expect(await contrast(page.locator('.ah-section-heading .ah-orange-button'))).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('[data-seller-filter="active"]')).toContainText('Aktivni');
    await expect(page.getByRole('searchbox', { name: 'Išči med oglasi' })).toBeVisible();
    // Every action of a listing sits on one line.
    const tops = await page.locator('.ah-seller-listing-actions').first().locator('.ah-pill:visible').evaluateAll(all => all.map(a => Math.round(a.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
});

test('English pages do not fall back to Slovenian in the phone navigation', async ({ page }) => {
    await open(page, { width: 390, lang: 'en' });
    await page.goto('/');
    await expect(page.locator('.ah-bottom-nav a > span')).toHaveText(['Home', 'Search', 'Sell', 'Saved', 'Account']);
});
