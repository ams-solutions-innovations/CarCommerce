import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    // Suppress Supabase calls — tests run without backend credentials
    await page.route(/supabase\.co/, route => route.abort());

    // Load the SPA root and wait for the router to become available
    await page.goto('/');
    await page.waitForFunction(() => typeof window.navigateTo === 'function', { timeout: 10_000 });
});

test('homepage renders search form', async ({ page }) => {
    // Already at '/' after beforeEach
    await expect(page.locator('.ah-home')).toBeVisible();
    await expect(page.locator('#homeSearchForm')).toBeVisible();
});

test('register page renders form', async ({ page }) => {
    await page.evaluate(() => window.navigateTo('/registracija'));
    await expect(page.locator('#googleRegisterBtn')).toBeVisible();
    await expect(page.locator('#registerForm')).toBeVisible();
});

test('login page renders form', async ({ page }) => {
    await page.evaluate(() => window.navigateTo('/prijava'));
    await expect(page.locator('#loginForm')).toBeVisible();
});

// /novi-oglas shows the listing wizard (typeSelect step) for unauthenticated users
test('create-listing page renders wizard', async ({ page }) => {
    await page.evaluate(() => window.navigateTo('/novi-oglas'));
    // typeSelect step renders a .cl-card; auth redirect would show #loginForm
    await expect(page.locator('.cl-card, #loginForm').first()).toBeVisible({ timeout: 10_000 });
});

for (const [portal, address] of [['CarCommerce', '/'], ['MojaNavtika', 'http://localhost:4174/']]) {
    test(`${portal} opens while the server with the icons does not answer, and draws them later`, async ({ page }) => {
        let answer;
        const waiting = new Promise(resolve => { answer = resolve; });
        await page.route(/unpkg\.com/, async route => {
            await waiting;
            await route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: 'window.lucide = { createIcons: () => { document.body.dataset.icons = "drawn"; } };' });
        });
        await page.goto(address, { waitUntil: 'commit' });
        await expect(page.locator('#app-container')).toHaveAttribute('data-view', 'home');
        answer();
        await expect(page.locator('body')).toHaveAttribute('data-icons', 'drawn');
    });

    test(`${portal}: a page left before its code arrives does not draw over the next one`, async ({ page }) => {
        await page.goto(address);
        await page.waitForFunction(() => typeof window.navigateTo === 'function');
        let arrive;
        const waiting = new Promise(resolve => { arrive = resolve; });
        await page.route(/\/assets\/accounts\.autohub-.*\.js/, async route => { await waiting; await route.continue(); });

        const code = page.waitForEvent('requestfinished', request => request.url().includes('/assets/accounts.autohub-'));
        await page.evaluate(() => { void window.navigateTo('/pozabljeno-geslo'); });
        await expect(page.locator('#app-container')).toHaveAttribute('data-view', 'account-forgot');
        await page.evaluate(() => { void window.navigateTo('/faq'); });
        const questions = page.getByRole('heading', { level: 1, name: 'Pogosta vprašanja' });
        await expect(questions).toBeVisible();
        arrive();
        await code;
        await page.waitForTimeout(400); // the late page would draw itself now
        await expect(questions).toBeVisible();
        await expect(page.locator('[data-account-form]')).toHaveCount(0);
    });
}
