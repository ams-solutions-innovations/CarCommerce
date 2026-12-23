import { test, expect } from '@playwright/test';

test('auction detail explains an unavailable listing', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/supabase\.co/, route =>
        route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Unavailable' }) }));
    await page.goto('/drazba?id=missing-auction');
    await expect(page.getByRole('alert')).toContainText('Dražbe ni mogoče prikazati');
    await expect(page.getByRole('link', { name: 'Nazaj na dražbe' })).toHaveAttribute('href', '/drazbe');
    expect(errors).toEqual([]);
});
