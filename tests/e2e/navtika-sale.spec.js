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
        ...Array.from({ length: 48 }, (_, i) => ({ ...vessel, id: 'older-' + i, price: 50000 })),
        vessel,
        { ...vessel, id: 'short', data: { ...vessel.data, lengthM: 9 } },
        { ...vessel, id: 'expensive', price: 24683 },
        { ...vessel, id: 'other', model: 'Other' },
        { ...vessel, id: 'wrong-portal', platform: 'avto' },
    ];
    await page.route(/\.supabase\.co\//, route => {
        const url = new URL(route.request().url());
        const limit = Number(url.searchParams.get('limit') || 48);
        return route.fulfill({ json: url.pathname === '/rest/v1/listings' ? rows.slice(0, limit) : [] });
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

test('Navtika restores both photos and the selected cover after reload', async ({ page }) => {
    await page.route(/supabase\.co/, route => route.fulfill({ json: [] }));
    page.on('dialog', dialog => dialog.accept());
    await page.goto('http://localhost:4174/');
    await page.evaluate(() => sessionStorage.setItem('navtika_seller_draft_guest',
        JSON.stringify({ _stepId: 'media', category: 'jadrnice', priceEur: 24681 })));
    await page.goto('http://localhost:4174/novi-oglas');
    const pictures = ['a.png', 'b.png'].map(name => ({
        name, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScL1WQAAAABJRU5ErkJggg==', 'base64'),
    }));
    await page.locator('#fileInput').setInputFiles(pictures);
    await page.locator('.cl-thumb[data-idx="1"]').dispatchEvent('click');
    await expect(page.locator('.cl-thumb.is-cover')).toHaveAttribute('data-idx', '1');
    await page.reload();
    await expect(page.locator('.cl-thumb')).toHaveCount(2);
    await expect(page.locator('.cl-thumb.is-cover')).toHaveAttribute('data-idx', '1');
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('navtika_seller_draft_guest')).priceEur)).toBe(24681);
});

test('Navtika gives no price verdict without a comparable listing and states its real contact details', async ({ page }) => {
    const row = { id: 'only', platform: 'navtika', status: 'active', item_type: 'vehicle', title: 'Bavaria Cruiser 34', brand: 'Bavaria',
        model: 'Cruiser 34', price: 24681, year: 2020, data: { category: 'jadrnice', lengthM: 10.1 } };
    await page.route(/supabase\.co/, route => route.fulfill({ json: new URL(route.request().url()).pathname === '/rest/v1/listings' ? [row] : [] }));
    await page.goto('http://localhost:4174/oglasi');
    await expect(page.locator('#carListingsContainer .listing-card')).toHaveCount(1, { timeout: 12000 });
    await expect(page.locator('#carListingsContainer .price-rating')).toHaveCount(0);

    await page.goto('http://localhost:4174/kontakt');
    await expect(page.locator('.contact-container')).toContainText('AMS Solutions d.o.o.');
    await expect(page.locator('.contact-container')).not.toContainText('123 4567');
    await expect(page.locator('.contact-container form')).toHaveCount(0);

    await page.goto('http://localhost:4174/iskanje-drazbe');
    await expect(page).toHaveURL(/\/drazbe$/);
});
