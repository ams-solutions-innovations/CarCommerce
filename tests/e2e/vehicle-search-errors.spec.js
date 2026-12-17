import { test, expect } from '@playwright/test';

test('a failed inventory page shows an error and retry loads the complete inventory', async ({ page }) => {
    let failSecondPage = true;
    const rows = Array.from({ length: 200 }, (_, index) => ({
        id: `vehicle-${index}`,
        title: `Toyota ${index}`,
        brand: 'Toyota',
        model: 'Corolla',
        price: 10000,
        platform: 'avto',
        status: 'active',
        item_type: 'vehicle',
        data: { category: 'avto' },
    }));

    await page.route(/supabase\.co/, async route => {
        const url = new URL(route.request().url());
        if (url.pathname !== '/rest/v1/listings') {
            return route.fulfill({ json: [] });
        }
        const range = route.request().headers().range || '';
        const offset = Number(url.searchParams.get('offset') || range.split('-')[0] || 0);
        if (offset >= 200 && failSecondPage) {
            return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
        }
        return route.fulfill({ json: offset >= 200 ? [] : rows });
    });

    await page.goto('/oglasi');
    await expect(page.getByRole('alert')).toContainText('Oglasov trenutno ni mogoče naložiti', { timeout: 20000 });
    await expect(page.locator('.listing-card')).toHaveCount(0);
    failSecondPage = false;
    await page.getByRole('button', { name: 'Poskusi znova' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('.listing-card').first()).toBeVisible();
});

test('a fresh search sees sold and new listings immediately across SPA navigation', async ({page}) => {
    let ids = ['a', 'b', 'c', 'd', 'e'];
    await page.route(/supabase\.co/, route => {
        const feed = new URL(route.request().url()).pathname === '/rest/v1/listings';
        return route.fulfill({ json: feed ? ids.map(id => ({
            id, brand: 'Toyota', model: 'Corolla', title: 'Toyota ' + id, price: 18000,
            platform: 'avto', item_type: 'vehicle', status: 'active', data: { category: 'avto' },
            promotion: { tier: id === 'e' ? 'free' : 'sponsored' },
        })) : [] });
    });
    await page.goto('/oglasi?make=Toyota');
    const cards = page.locator('.listing-card');
    await expect(cards).toHaveCount(5);
    await page.evaluate(() => window.navigateTo('/primerjava'));
    await expect(page.locator('.ah-compare-page')).toBeVisible();
    ids = ['b','c','d','e','f'];
    await page.evaluate(() => window.navigateTo('/oglasi?make=Toyota'));
    await expect(page.locator('.listing-card[data-car-id="f"]')).toBeVisible();
    await expect(page.locator('.listing-card[data-car-id="a"]')).toHaveCount(0);
    await expect(cards).toHaveCount(5);
});
