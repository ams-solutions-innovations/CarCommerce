import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    const user = {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'profile@example.test',
        aud: 'authenticated',
        role: 'authenticated',
        user_metadata: { display_name: 'Testni uporabnik' },
        app_metadata: { provider: 'email' },
    };
    await page.addInitScript(user => {
        const encode = value => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp })}.fixture`;
        localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({
            access_token, refresh_token: 'fixture', expires_at: exp, expires_in: 3600, token_type: 'bearer', user,
        }));
    }, user);
    await page.route(/supabase\.co/, route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/auth/v1/user') return route.fulfill({ json: user });
        if (path === '/rest/v1/profiles') return route.fulfill({ json: { id: user.id, prefs: {}, updated_at: '2026-01-01T00:00:00Z' } });
        return route.fulfill({ json: [] });
    });
});

test('an incomplete export identifies failed records and preserves empty results', async ({ page }) => {
    await page.goto('/profil?tab=settings');
    await expect(page.locator('[data-gdpr-export]')).toBeEnabled();
    await page.route('**/rest/v1/bookings*', route =>
        route.fulfill({ status: 403, json: { message: 'Denied' } }), { times: 1 });
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-gdpr-export]').click();
    const download = await downloadPromise;
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));

    expect(payload.exportStatus).toEqual({ complete: false, failedRecords: ['bookings'] });
    expect(payload.records.bookings).toBeNull();
    expect(payload.records.reviews).toEqual([]);
    await expect(page.locator('[data-export-status]')).toContainText('Izvoz je nepopoln');
    await expect(page.locator('[data-export-status]')).toContainText('rezervacije');

    const retryDownload = page.waitForEvent('download');
    await page.locator('[data-gdpr-export]').click();
    const retryChunks = [];
    for await (const chunk of await (await retryDownload).createReadStream()) retryChunks.push(chunk);
    const retryPayload = JSON.parse(Buffer.concat(retryChunks).toString('utf8'));
    expect(retryPayload.exportStatus).toEqual({ complete: true, failedRecords: [] });
    expect(retryPayload.records.bookings).toEqual([]);
    await expect(page.locator('[data-export-status]')).toHaveText('Izvoz je pripravljen.');
});

test('account deletion requires confirmation and leaves export available after rejection', async ({ page }) => {
    const calls = [];
    await page.route('**/api/account', route => {
        calls.push(route.request().method());
        return route.fulfill({ status: 401, json: { error: 'Ponovno se prijavite.' } });
    });
    await page.goto('/profil?tab=settings');
    await page.locator('[data-delete-account]').click();
    const dialog = page.getByRole('dialog', { name: 'Izbriši račun' });
    const confirm = dialog.locator('[name="confirm"]');
    await confirm.fill('NE');
    await dialog.locator('[type="submit"]').click();
    await expect(dialog.getByRole('alert')).toContainText('Vpišite IZBRIŠI');
    expect(calls).toEqual([]);
    await confirm.fill('IZBRIŠI');
    await dialog.locator('[type="submit"]').click();
    await expect(dialog.getByRole('alert')).toContainText('Ponovno se prijavite.');
    expect(calls).toEqual(['DELETE']);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-gdpr-export]')).toBeEnabled();
});

test('Navtika partial export identifies the failed section', async ({page}) => {
    await page.goto('http://localhost:4174/profil');
    const button = page.locator('#btnGdprExport');
    await expect(button).toBeEnabled();
    await page.route('**/rest/v1/bookings*', route => route.fulfill({status:403,json:{message:'Denied'}}));
    const download = page.waitForEvent('download');
    await button.click();
    await download;
    await expect(page.locator('[data-export-status]')).toContainText('rezervacije');
    await expect(button).toBeEnabled();
});
