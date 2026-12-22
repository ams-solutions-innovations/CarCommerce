import { test, expect } from '@playwright/test';
import { businesses, mockBusinesses } from './businessFixtures.js';

const user = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'stranka@example.invalid', user_metadata: { full_name: 'Testna Stranka' } };
const service = businesses[0];
const attack = '"><img src=x onerror="window.__xss=1">';

async function open(page, { signed = true, prefs = {}, list, extra } = {}) {
    await page.route(/cdn\.jsdelivr\.net/, route => route.abort());
    await page.route(/supabase\.co/, route => {
        const path = new URL(route.request().url()).pathname;
        return route.fulfill({ json: path === '/auth/v1/user' ? user : path === '/rest/v1/profiles' ? { id: user.id, display_name: 'Testna Stranka', email: user.email, prefs } : [] });
    });
    await mockBusinesses(page, { list, extra });
    await page.addInitScript(({ user, signed }) => {
        localStorage.setItem('avto_lang', 'sl');
        if (!signed) return;
        const encode = value => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
        const exp = Math.floor(Date.now() / 1000) + 3600;
        localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ user, expires_at: exp, expires_in: 3600, token_type: 'bearer', refresh_token: 'fixture', access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp })}.fixture` }));
        localStorage.setItem(`avto_vehicles_${user.id}`, JSON.stringify([{ id: 'v1', brand: 'Toyota', model: 'RAV4', year: 2020 }]));
    }, { user, signed });
}

test('a customer proposes free times to a verified business', async ({ page }) => {
    // Monday, so the opening hours of the fixture apply to the next Monday too.
    await page.clock.setFixedTime(new Date('2027-03-01T09:10:00Z'));
    let sent;
    await open(page, { extra: {
        'rpc/business_busy_slots': () => [{ day: '2027-03-08', slot: '09:00' }, { day: '2027-03-09', slot: null }],
        bookings: request => { if (request.method() === 'POST') sent = request.postDataJSON(); return { id: '99999999-9999-4999-8999-999999999999' }; },
        businesses: request => request.headers().accept?.includes('vnd.pgrst.object') ? service : [service],
    } });
    await page.goto(`/booking?businessId=${service.id}&service=svc-oil`);
    await page.locator('.vehicle-card').click();
    await page.locator('#wizardNext').click();
    await expect(page.locator('[data-sid="svc-oil"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('[data-sid="svc-check"]').click();
    await expect(page.locator('#bookingSummaryTotal')).toContainText('49 €');
    await page.locator('#wizardNext').click();
    for (const closed of ['2027-03-06', '2027-03-07', '2027-03-09']) await expect(page.locator(`[data-date="${closed}"]`)).toHaveCount(0);
    await page.locator('[data-date="2027-03-08"]').click();
    await expect(page.locator('[data-time="09:00"]')).toHaveCount(0);
    await expect(page.locator('[data-time="17:00"]')).toHaveCount(0);
    await page.locator('[data-time="09:30"]').click();
    await page.locator('#addProposedSlotBtn').click();
    await page.locator('#bookingNotes').fill(attack);
    await page.locator('#wizardNext').click();
    await page.locator('#confirmBookingBtn').click();
    await expect(page.locator('.success-title')).toHaveText('Rezervacija je poslana');
    expect(sent).toMatchObject({ provider_id: service.owner_id, customer_id: user.id, status: 'pending', total_price: 49,
        data: { services: ['Menjava olja', 'Pregled vozila'], proposedSlots: [{ date: '2027-03-08', time: '09:30' }], businessId: service.id } });
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('booking explains an unverified business, a missing sign-in and an unknown business', async ({ page }) => {
    await open(page, { signed: false, list: [service, { ...businesses[1], tier: 'unverified' }] });
    await page.goto(`/booking?businessId=${businesses[1].id}`);
    await expect(page.getByRole('alert')).toContainText('Podjetje še ni potrjeno');
    await expect(page.getByRole('link', { name: 'Nazaj na profil podjetja' })).toHaveAttribute('href', `/poslovni-profil?id=${businesses[1].id}`);
    await page.goto(`/booking?businessId=${service.id}`);
    await expect(page.getByRole('alert')).toContainText('Za rezervacijo se prijavite');
    await page.goto('/booking?businessId=biz-1');
    await expect(page.getByRole('alert')).toContainText('Podjetje ni najdeno');
});

test('a public profile shows real data, escapes it and accepts one review', async ({ page }) => {
    const hostile = { ...service, name: 'Servis' + attack, data: { ...service.data, description: attack, brands: attack, tagline: attack, website: 'javascript:alert(1)', contact: { address: attack, phone: attack, email: attack }, social: { facebook: 'javascript:alert(1)' } } };
    let reviews = [];
    await open(page, { list: [hostile], extra: {
        bookings: () => [{ id: 'done' }],
        reviews: request => { if (request.method() === 'POST') reviews = [{ ...request.postDataJSON(), id: 'r1', created_at: '2026-12-01T00:00:00Z' }]; return reviews; },
    } });
    await page.goto(`/poslovni-profil?id=${service.id}`);
    // Without a cover image the header must still show the name and actions.
    await expect(page.locator('#bizName')).toBeInViewport();
    await page.locator('#bizContactBtn').click();
    await expect(page.locator('dialog [name="message"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tab-storitve')).toContainText('Menjava olja');
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    const hero = await page.locator('#bizHero').boundingBox();
    for (const part of ['#bizName', '#bizHeroActions > :last-child']) {
        const box = await page.locator(part).boundingBox();
        expect(box.y).toBeGreaterThanOrEqual(hero.y);
        expect(box.x + box.width).toBeLessThanOrEqual(hero.x + hero.width + 1);
    }
    await page.screenshot({ path: 'scratch/autohub-qa/business-profile-mobile.png' });
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.locator('[data-tab="o-podjetju"]').click();
    await page.locator('[data-tab="ocene"]').click();
    await page.locator('#bizReviewForm [name="rating"]').selectOption('5');
    await page.locator('#bizReviewForm [name="comment"]').fill('Hitro in pošteno ' + attack);
    await page.locator('#bizReviewForm button').click();
    await expect(page.locator('.biz-review-text')).toContainText('Hitro in pošteno');
    await expect(page.locator('#bizReviewForm')).toHaveCount(0);
    expect(reviews[0]).toMatchObject({ target_type: 'business', target_id: service.id, author_id: user.id, rating: 5 });
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('a business confirms a proposed time and sees only allowed steps', async ({ page }) => {
    const booking = { id: 'aaaaaaaa-1111-4111-8111-111111111111', provider_id: user.id, status: 'pending', date: '2027-03-08', time: '09:30', total_price: 49, notes: attack, data: { customerName: attack, services: [attack], proposedSlots: [{ date: '2027-03-08' + attack, time: '09:30' }, { date: '2027-03-10', time: '10:00' }] } };
    let changed;
    await open(page, { prefs: { sellerType: 'business', businessRoles: ['mechanic', 'carwash'], businessTier: 'verified' }, extra: {
        businesses: () => ({ tier: 'unverified' }),
        bookings: request => { if (request.method() === 'PATCH') { changed = request.postDataJSON(); Object.assign(booking, changed); } return [booking]; },
    } });
    await page.goto('/b2b/rezervacije');
    await expect(page.locator('.b2b-company-tier')).toHaveClass(/unverified/);
    await expect(page.locator('[data-action="status"] option')).toHaveText(['Čaka potrditve', 'Potrjeno', 'Preklicano']);
    await page.locator('[data-action="confirm-slot"][data-date="2027-03-10"]').click();
    await expect(page.locator('[data-action="status"] option')).toHaveText(['Potrjeno', 'Zaključeno', 'Preklicano']);
    expect(changed).toEqual({ status: 'confirmed', date: '2027-03-10', time: '10:00' });
    await page.goto('/b2b/pralnica');
    await expect(page.locator('#todayList')).toContainText('ni potrjenih rezervacij');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});
