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
