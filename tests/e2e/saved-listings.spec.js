import { test, expect } from '@playwright/test';
import { listing, mockListings, PORTAL } from './listingFixtures.js';

const cars = {
    avto: { category: 'avto', bodyType: 'Karavan', make: 'Škoda', model: 'Octavia', priceEur: 12900 },
    navtika: { category: 'colni', bodyType: 'Gliser', make: 'Elan', model: 'Power 42', priceEur: 45900 },
};

for (const [portal, base] of Object.entries(PORTAL)) {
    const row = listing(portal, 1, cars[portal]);
    const pages = { 'the results': ['/oglasi', '.listing-fav-btn:visible'], 'the listing itself': [`/oglas?id=${row.id}`, '#lpFavBtn:visible'] };

    for (const [where, [path, heart]] of Object.entries(pages)) {
        test(`saving from ${where} keeps the price and the place of the keyboard (${portal})`, async ({ page }) => {
            const server = await mockListings(page, { rows: [row], signedIn: true });
            await page.goto(base + path);
            const button = page.locator(heart).first();
            await button.press('Enter');
            // The price tells later that the listing has become cheaper.
            await expect.poll(() => server.prefs.favourites).toEqual([expect.objectContaining({ listingId: row.id, title: row.title, priceEur: row.price })]);
            if (portal === 'avto' && where === 'the listing itself') {
                const folders = page.getByRole('dialog', { name: 'Dodaj v mapo' });
                await expect(folders).toBeVisible();
                await page.keyboard.press('Escape');
                await expect(folders).toHaveCount(0);
            }
            await expect(button).toBeFocused();
            await expect(button).toHaveClass(/active/);
            await button.press('Enter');
            await expect.poll(() => server.prefs.favourites).toEqual([]);
            await expect(button).not.toHaveClass(/active/);
            await expect(button).toBeFocused();
        });

        test(`a heart on ${where} that could not be saved says so (${portal})`, async ({ page }) => {
            const server = await mockListings(page, { rows: [row], signedIn: true });
            server.refusingPrefs = true;
            await page.goto(base + path);
            const button = page.locator(heart).first();
            await button.click();
            await expect(page.locator('#toast-container')).toContainText('Priljubljenih ni bilo mogoče posodobiti');
            await expect(button).not.toHaveClass(/active/);
        });
    }
}
