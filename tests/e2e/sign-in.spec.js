import { test, expect } from '@playwright/test';
import { listing, mockListings, PORTAL } from './listingFixtures.js';

const cars = { avto: { category: 'avto', bodyType: 'Karavan', make: 'Škoda', model: 'Octavia', priceEur: 12900 }, navtika: { category: 'colni', bodyType: 'Gliser', make: 'Elan', model: 'Power 42', priceEur: 12900 } };
async function signIn(page) {
    await page.locator('#email').fill('seller@example.test');
    await page.locator('#password').fill('StrongPassword123!');
    await page.locator('#loginForm [type="submit"]').click();
}

for (const [portal, base] of Object.entries(PORTAL)) {
    test(`a refused page opens after sign-in and Back does not lead to the refusal again (${portal})`, async ({ page }) => {
        await mockListings(page);
        await page.goto(`${base}/kontakt`);
        await page.evaluate(() => window.navigateTo('/profil?tab=garage'));
        const refused = `${base}/prijava?next=${encodeURIComponent('/profil?tab=garage')}`;
        await expect(page).toHaveURL(refused);
        await page.goBack();
        await expect(page).toHaveURL(`${base}/kontakt`);
        await expect(page.locator('#loginForm')).toHaveCount(0);
        await page.goForward();
        await expect(page).toHaveURL(refused);
        await expect(page.locator('#loginForm')).toBeVisible();
        await signIn(page);
        await expect(page).toHaveURL(`${base}/profil?tab=garage`);
    });

    test(`the sign-in window works with the keyboard and brings the person back (${portal})`, async ({ page }) => {
        const server = await mockListings(page, { rows: [listing(portal, 1, cars[portal])] });
        let returnTo;
        await page.route(/\/auth\/v1\/authorize/, route => {
            returnTo = new URL(new URL(route.request().url()).searchParams.get('redirect_to'));
            return route.fulfill({ contentType: 'text/html', body: 'Google' });
        });
        await page.goto(`${base}/oglasi`);
        const heart = page.locator('.listing-fav-btn:visible').first();
        const gate = page.getByRole('dialog', { name: 'Shrani med priljubljene' });

        await heart.click();
        await expect(gate.locator('[name="email"]:visible')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(gate).toHaveCount(0);

        // A new account: the rules of the registration page, then the e-mail has to be confirmed.
        await heart.click();
        await gate.getByRole('button', { name: 'Registracija', exact: true }).click();
        const form = gate.locator('[data-form="register"]');
        await form.locator('[name="name"]').fill('Testna oseba');
        await form.locator('[name="email"]').fill('nova@example.test');
        await form.locator('[name="password"]').fill('prekratko');
        await form.locator('[type="submit"]').click();
        expect(server.signup).toBeUndefined();
        await form.locator('[name="password"]').fill('StrongPassword123!');
        await form.locator('[type="submit"]').click();
        expect(server.signup).toBeUndefined();
        await form.locator('[name="terms"]').check();
        await form.locator('[type="submit"]').click();
        await expect(page).toHaveURL(`${base}/potrdi-eposto`);
        expect(server.signup.data.terms_accepted_at).toBeTruthy();

        await page.goto(`${base}/oglasi`);
        await heart.click();
        await gate.locator('[data-google]:visible').click();
        await expect.poll(() => returnTo?.searchParams.get('next')).toBe('/oglasi');
    });

    test(`a lost connection at sign-in is told in words (${portal})`, async ({ page }) => {
        await mockListings(page);
        await page.route(/\/auth\/v1\/token/, route => route.abort());
        await page.goto(`${base}/prijava`);
        await signIn(page);
        await expect(page.getByText('Preverite internetno povezavo in poskusite znova.')).toBeVisible();
        await expect(page.locator('#loginForm [type="submit"]')).toBeEnabled();
    });

    test(`a listing written before sign-in waits in the review (${portal})`, async ({ page }) => {
        await mockListings(page);
        await page.addInitScript(([key, draft]) => { if (!sessionStorage.getItem('visited')) { sessionStorage.setItem('visited', '1'); sessionStorage.setItem(key, JSON.stringify(draft)); } },
            [`${portal}_seller_draft_guest`, { ...listing(portal, 1, cars[portal]).data, description: 'Lepo ohranjeno, redno servisirano.', _stepId: 'auth', _exteriorUrls: [], _interiorUrls: [] }]);
        page.on('dialog', dialog => dialog.accept());
        await page.goto(`${base}/novi-oglas`);
        await page.locator('#btnSignIn').click();
        await expect(page).toHaveURL(`${base}/prijava?next=%2Fnovi-oglas`);
        // A new account is confirmed by e-mail first; the way back to the listing has to survive that.
        await page.locator('a[href$="/registracija?next=%2Fnovi-oglas"]').last().click();
        await page.locator('#fullname').fill('Testna oseba');
        await page.locator('#email').fill('seller@example.test');
        await page.locator('#region').selectOption({ index: 1 });
        await page.locator('#password').fill('StrongPassword123!');
        if (portal === 'navtika') await page.locator('#confirmPassword').fill('StrongPassword123!');
        await page.locator('#regTerms, [name="terms"]').check();
        await page.locator('#registerForm [type="submit"]').click();
        await page.locator('a[href$="/prijava?next=%2Fnovi-oglas"]').last().click();
        await signIn(page);
        await expect(page.locator('#btnRevNext')).toBeVisible();
        await expect(page.locator('#clStepContainer')).toContainText(cars[portal].model);
    });
}
