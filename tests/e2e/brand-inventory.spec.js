import { test, expect } from '@playwright/test';

for (const complete of [true, false]) {
    test('mobile brand totals with ' + (complete ? 'complete' : 'unavailable') + ' inventory', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.route(/supabase\.co/, route => {
            const url = new URL(route.request().url());
            if (!url.pathname.endsWith('/rpc/avto_brand_inventory')) return route.fulfill({ json: [] });
            expect(route.request().postDataJSON()).toEqual({ p_category: 'avto' });
            return route.fulfill(complete ? { json: { VW: 1, Volkswagen: 2 } } : { status: 503, json: {} });
        });
        await page.goto('/iskanje?cat=avto');
        const make = page.locator('.custom-select-container:has(+ #make)');
        await expect(page.locator('#make option[value="Volkswagen"]').first()).toBeAttached();
        if (complete) await expect(page.locator('#make option[value="Volkswagen"]').first()).toHaveAttribute('data-count', '3');
        await make.locator('.custom-select-trigger').click();
        const menu = page.locator('.custom-select-menu.open');
        await expect(menu.getByText('Volkswagen', { exact: true }).first()).toBeVisible();
        if (complete) await expect(menu.locator('[data-value="Volkswagen"] .custom-select-brand-count').first()).toHaveText('3');
        else await expect(menu.locator('.custom-select-brand-count')).toHaveCount(0);
        await expect(menu).not.toContainText('18.050');
    });
}
