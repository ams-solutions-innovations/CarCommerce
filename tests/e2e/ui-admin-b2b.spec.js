import { test, expect } from '@playwright/test';

// Regressions of the admin panel, the business workspace and the boat portal shell.
const NAVTIKA = 'http://localhost:4174';
const uid = '22222222-2222-4222-8222-222222222222';
const when = '2026-10-13T08:00:00Z';
const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'qa@example.invalid', email_confirmed_at: when,
    user_metadata: { display_name: 'QA', terms_accepted_at: when } };
const boat = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', owner_id: uid, platform: 'navtika', status: 'active', item_type: 'vehicle',
    title: 'Bavaria Cruiser 34', brand: 'Bavaria', model: 'Cruiser 34', year: 2020, price: 124681, created_at: when,
    data: { category: 'jadrnice', lengthM: 10.35, engineHoursUsed: 1640, powerKw: 85, cabins: 3, berths: 8, contact: { name: 'Prodajalec' }, images: { exterior: [], interior: [] } } };
const tire = { id: '7e000000-0000-4000-8000-000000000001', provider_id: uid, status: 'picked_up', created_at: when,
    data: { customerName: 'Maksimiljan Dolgopriimkar-Zagorelec', customerContact: '+386 40 123 456', vehicleLabel: 'LJ ABC-123', tireBrand: 'Continental', tireSize: '205/55 R16', season: 'winter', quantity: 4, storageLocation: { rack: 'A', shelf: '3', position: '12' } } };

async function open(page, { platform = 'avto', admin = false, signed = true, tables = {} } = {}) {
    const business = { id: uid, owner_id: uid, platform, name: 'Servis z zelo dolgim imenom in podružnicami d.o.o.', role: 'mechanic', tier: 'verified',
        created_at: when, updated_at: when, data: { businessTypes: ['service', 'vulcanizer'], location: { city: 'Koper' }, contact: {} } };
    const rows = {
        profiles: { id: uid, is_admin: admin, display_name: 'QA', email: user.email,
            prefs: { sellerType: admin ? 'private' : 'business', businessRoles: ['mechanic', 'vulcanizer'] } },
        businesses: [business], tire_storage: [tire], ...tables,
    };
    const writes = [];
    await page.route(/cdn\.jsdelivr\.net|unpkg\.com/, r => r.abort());
    await page.route(/\/api\//, r => r.fulfill({ json: r.request().url().includes('/listings/') ? boat : {} }));
    await page.route(/supabase\.co/, r => {
        const request = r.request();
        const name = new URL(request.url()).pathname.replace('/rest/v1/', '');
        if (name === '/auth/v1/user') return r.fulfill({ json: user });
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push([name, request.postDataJSON()]);
        const single = request.headers().accept?.includes('vnd.pgrst.object');
        const json = rows[name] ?? [];
        return r.fulfill({ json: single && Array.isArray(json) ? json[0] ?? null : json });
    });
    await page.addInitScript(({ user, signed }) => {
        for (const portal of ['avto', 'navtika']) {
            localStorage.setItem(portal + '_lang', 'sl');
            localStorage.setItem(portal + '_cookie_consent', JSON.stringify({ version: '2026-11', necessary: true, functional: false, analytics: false, marketing: false }));
        }
        if (!signed) return;
        const enc = value => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
        const exp = Math.floor(Date.now() / 1000) + 3600;
        localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ user, expires_at: exp, expires_in: 3600, token_type: 'bearer', refresh_token: 'fixture',
            access_token: `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp, aal: 'aal2' })}.fixture` }));
    }, { user, signed });
    return writes;
}

// Body width as well: an overflow that is only clipped still zooms out phone browsers.
const expectNoSideScroll = async (page, where) => expect(await page.evaluate(() =>
    Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth), where).toBeLessThanOrEqual(0);

test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('admin sections fit the screen and the sidebar closes', async ({ page }) => {
        await open(page, { admin: true });
        await page.goto('/admin');
        const sidebar = page.locator('#adm-sidebar');
        const menu = page.locator('#adm-toggle-sidebar');
        await menu.click();
        await expect(sidebar).toHaveClass(/adm-sidebar--open/);
        await page.keyboard.press('Escape');
        await expect(sidebar).not.toHaveClass(/adm-sidebar--open/);
        await expect(menu).toBeFocused();
        for (const section of ['users', 'businesses', 'taxonomy', 'reports', 'settings']) {
            await menu.click();
            await sidebar.locator(`[data-section="${section}"]`).click();
            await expect(sidebar).not.toHaveClass(/adm-sidebar--open/);
            await expect(page.locator('#adm-content .adm-spinner')).toHaveCount(0);
            await expectNoSideScroll(page, section);
        }
    });

    test('business pages fit the screen', async ({ page }) => {
        await open(page);
        for (const path of ['/b2b', '/b2b/rezervacije', '/b2b/storitve', '/b2b/hotel-gum', '/b2b/servis-vnos', '/b2b/profil']) {
            await page.goto(path);
            await expect(page.locator('#b2b-main > *').first()).toBeVisible();
            await expect(page.locator('.b2b-loading')).toHaveCount(0);
            await expectNoSideScroll(page, path);
        }
    });

    test('boat results keep filters and sorting', async ({ page }) => {
        await open(page, { platform: 'navtika', tables: { listings: [boat] } });
        await page.goto(NAVTIKA + '/oglasi');
        const card = page.locator('.listing-card');
        await expect(card).toHaveCount(1, { timeout: 12000 });
        await expect(card).toContainText('124.681 €');
        await expect(page.locator('.results-header .sort-wrap')).toBeVisible();
        const toggle = page.locator('#mobileFilterToggle');
        await toggle.click();
        await expect(page.getByRole('dialog', { name: 'Filtri' })).toBeVisible();
        await expect(page.locator('#filterSheetClose')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(toggle).toBeFocused();
        await expectNoSideScroll(page, '/oglasi');
        await page.goto(NAVTIKA + '/oglasi?make=Neobstoječa');
        await expect(page.getByText('Ni zadetkov')).toBeVisible({ timeout: 12000 });
    });
});

test('admin command palette finds a section without the mouse', async ({ page }) => {
    await open(page, { admin: true });
    await page.goto('/admin');
    await expect(page.locator('#adm-content')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#adm-cmd-input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#adm-cmd-overlay')).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await page.locator('#adm-cmd-input').fill('podjetja');
    await page.keyboard.press('Enter');
    await expect(page.locator('#adm-cmd-overlay')).toHaveCount(0);
    await expect(page.locator('#biz-filter')).toBeVisible();
});

test('editing picked-up tyres does not return them to storage', async ({ page }) => {
    const writes = await open(page);
    await page.goto('/b2b/hotel-gum');
    await page.locator('#tireStatusFilter').selectOption('picked_up');
    const edit = page.locator(`[data-edit="${tire.id}"]`);
    await edit.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(edit).toBeFocused();
    await edit.click();
    await dialog.locator('[type="submit"]').click();
    await expect.poll(() => writes.filter(([name]) => name === 'tire_storage').length).toBe(1);
    expect([writes.find(([name]) => name === 'tire_storage')[1]].flat()[0].status).toBe('picked_up');
});

test('boat portal shell shows its own brand and working links', async ({ page }) => {
    await open(page, { platform: 'navtika', signed: false });
    await page.goto(NAVTIKA + '/prijava');
    await expect(page.locator('.sticky-nav .logo-text')).toHaveText('MojaNavtika.si');
    await expect(page.locator('.auth-card')).toContainText('MojaNavtika');
    await expect(page.locator('footer').first()).not.toContainText('undefined');
    await page.locator('.toggle-pw').click();
    await expect(page.locator('.password-wrapper input')).toHaveAttribute('type', 'text');
    await page.locator('.forgot-link').click();
    await expect(page).toHaveURL(/\/pozabljeno-geslo/);
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await page.goto(NAVTIKA + '/ne-obstaja');
    await expect(page.locator('.error-page')).toContainText('404');
});

test('boat listing shows real values in Slovenian format', async ({ page }) => {
    await open(page, { platform: 'navtika', tables: { listings: [boat] } });
    await page.goto(`${NAVTIKA}/oglas?id=${boat.id}`);
    const main = page.locator('#app-container');
    await expect(main).toContainText('124.681 €');
    await expect(main).toContainText('10,35 m');
    await expect(main).toContainText('1.640 h');
    await expect(main).toContainText('3 kabine / 8 ležišč');
    await expect(main).not.toContainText('Invalid Date');
});

test('boat listing form names the missing fields', async ({ page }) => {
    await open(page, { platform: 'navtika' });
    await page.goto(NAVTIKA + '/novi-oglas');
    await page.locator('.cl-entry-card').first().click();
    await page.locator('#btnCatNext').click();
    await page.locator('#btnBasicNext').click();
    await expect(page.locator('[data-wizard-error]')).toHaveText('Izpolnite označena obvezna polja.');
    await expect(page.locator('.custom-select-trigger.cl-select--error').first()).toBeVisible();
    await expect(page.getByLabel('Dolžina plovila (m)')).toHaveClass(/cl-input--error/);
});
