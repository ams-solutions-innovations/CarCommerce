import { test, expect } from '@playwright/test';

test('mobile Navtika keeps published vessels, prices and contact in filtered results', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const vessel = {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        platform: 'navtika', status: 'active', item_type: 'vehicle',
        title: 'Bavaria Cruiser 34', brand: 'Bavaria', model: 'Cruiser 34', price: 24681, year: 2020,
        data: { category: 'jadrnice', lengthM: 10.1, beamM: 3.42, contact: { name: 'TEST', showPhone: false } },
    };
    const rows = [
        vessel,
        { ...vessel, id: 'short', data: { ...vessel.data, lengthM: 9 } },
        { ...vessel, id: 'expensive', price: 24683 },
        { ...vessel, id: 'other', model: 'Other' },
        { ...vessel, id: 'wrong-portal', platform: 'avto' },
    ];
    await page.route(/\.supabase\.co\//, route => {
        const url = new URL(route.request().url());
        return route.fulfill({ json: url.pathname === '/rest/v1/listings' ? rows : [] });
    });
    await page.goto('http://localhost:4174/oglasi?make=Bavaria&model=Cruiser+34&priceFrom=24680&priceTo=24682&lengthFrom=10&lengthTo=11');
    const cards = page.locator('#carListingsContainer .listing-card');
    await expect(cards).toHaveCount(1, { timeout: 12000 });
    await expect(cards).toHaveAttribute('data-car-id', vessel.id);
    await expect(cards.locator('.price-value')).toContainText('24.681');
    await expect(page.locator('.results-header h1 span')).toHaveText('(1)');
    await page.locator('#sortSelect').selectOption('price-desc', { force: true });
    await expect(cards).toHaveCount(1);
    await cards.locator('.list-contact-btn').dispatchEvent('click');
    await expect(page.locator('textarea[name="message"]')).toBeVisible();
});
