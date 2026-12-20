import { test, expect } from '@playwright/test';

for (const complete of [true, false]) {
    test('mobile brand totals with ' + (complete ? 'complete' : 'partial') + ' inventory', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.route(/supabase\.co/, route => {
            const url = new URL(route.request().url());
            if (!url.searchParams.get('select')?.includes('category:data')) return route.fulfill({ json: [] });
            expect(url.searchParams.get('platform')).toBe('eq.avto');
            expect(url.searchParams.get('status')).toBe('eq.active');
            expect(url.searchParams.get('item_type')).toBe('eq.vehicle');
            return route.fulfill({
                headers: { 'content-range': complete ? '0-2/3' : '0-2/4', 'access-control-expose-headers': 'content-range' },
                json: [{ brand: 'Volkswagen', category: 'avto' }, { brand: 'Volkswagen', category: 'motor' },
                    { brand: 'Volkswagen', entry: 'auction' }],
            });
        });
        await page.goto('/iskanje?cat=avto');
        const make = page.locator('.custom-select-container:has(+ #make)');
        await expect(page.locator('#make option[value="Volkswagen"]').first()).toBeAttached();
        if (complete) await expect(page.locator('#make option[value="Volkswagen"]').first()).toHaveAttribute('data-count', '1');
        await make.locator('.custom-select-trigger').click();
        const menu = page.locator('.custom-select-menu.open');
        await expect(menu.getByText('Volkswagen', { exact: true }).first()).toBeVisible();
        if (complete) await expect(menu.locator('[data-value="Volkswagen"] .custom-select-brand-count').first()).toHaveText('1');
        else await expect(menu.locator('.custom-select-brand-count')).toHaveCount(0);
        await expect(menu).not.toContainText('18.050');
    });
}
