import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.route(/supabase\.co/, route => route.abort());
});

test('home car model dropdown puts popular & newest models alphabetically before older/remaining models', async ({ page }) => {
    await page.goto('/');
    await page.locator('#home-make option[value="Audi"]').first().waitFor({ state: 'attached', timeout: 10_000 });

    // Select Audi
    const makeContainer = page.locator('.custom-select-container:has(+ #home-make)').first();
    await makeContainer.locator('.custom-select-trigger').click();
    await makeContainer.locator('.custom-select-option[data-value="Audi"]').first().click();

    await page.locator('#home-model option[value="Q6 e-tron"]').waitFor({ state: 'attached', timeout: 10_000 });

    const modelContainer = page.locator('.custom-select-container:has(+ #home-model)').first();
    await modelContainer.locator('.custom-select-trigger').click();
    const menu = modelContainer.locator('.custom-select-menu');
    await expect(menu).toHaveClass(/open/);

    const items = await menu.locator('.custom-select-option').evaluateAll(els =>
        els.map(el => ({
            text: el.textContent.trim(),
            value: el.dataset.value || '',
            isLabel: el.classList.contains('popular-label'),
            isPopular: el.dataset.popular === 'true',
        }))
    );

    const popHeaderIdx = items.findIndex(i => i.isLabel && /Priljubljeni/i.test(i.text));
    const restHeaderIdx = items.findIndex(i => i.isLabel && /Ostali modeli/i.test(i.text));
    expect(popHeaderIdx).toBeGreaterThan(-1);
    expect(restHeaderIdx).toBeGreaterThan(popHeaderIdx);

    const popularModels = items.slice(popHeaderIdx + 1, restHeaderIdx).map(i => i.value);
    const restModels = items.slice(restHeaderIdx + 1).map(i => i.value);

    // Popular + newest models are present in the top section
    expect(popularModels).toContain('A4');
    expect(popularModels).toContain('Q4 e-tron');
    expect(popularModels).toContain('Q6 e-tron');
    // Older vintage models are in the second section
    expect(restModels).toContain('80/90');
    expect(restModels).toContain('100 (C1)');

    // Both sections are alphabetically sorted (sl locale)
    const sortedPop = [...popularModels].sort((a, b) => a.localeCompare(b, 'sl', { sensitivity: 'base' }));
    const sortedRest = [...restModels].sort((a, b) => a.localeCompare(b, 'sl', { sensitivity: 'base' }));
    expect(popularModels).toEqual(sortedPop);
    expect(restModels).toEqual(sortedRest);

    // Search filters across both sections and hides section headers
    await menu.locator('.custom-select-search').fill('100');
    await expect(menu.locator('.custom-select-option[data-value="100 (C1)"]')).toBeVisible();
    await expect(menu.locator('.custom-select-option.popular-label').first()).not.toBeVisible();
});

test('motorcycle model dropdown also groups popular & newest models before vintage models', async ({ page }) => {
    await page.goto('/');
    await page.locator('.tab-btn[data-category="motor"]').click();
    await page.locator('#home-make option[value="Yamaha"]').first().waitFor({ state: 'attached', timeout: 10_000 });

    const makeContainer = page.locator('.custom-select-container:has(+ #home-make)').first();
    await makeContainer.locator('.custom-select-trigger').click();
    await makeContainer.locator('.custom-select-option[data-value="Yamaha"]').first().click();

    await page.locator('#home-model option[value="MT-07"]').waitFor({ state: 'attached', timeout: 10_000 });
    const modelContainer = page.locator('.custom-select-container:has(+ #home-model)').first();
    await modelContainer.locator('.custom-select-trigger').click();
    const menu = modelContainer.locator('.custom-select-menu');

    const items = await menu.locator('.custom-select-option').evaluateAll(els =>
        els.map(el => ({ value: el.dataset.value || '', isLabel: el.classList.contains('popular-label') }))
    );

    const popHeaderIdx = items.findIndex(i => i.isLabel);
    const restHeaderIdx = items.findIndex((i, idx) => idx > popHeaderIdx && i.isLabel);
    expect(popHeaderIdx).toBeGreaterThan(-1);
    expect(restHeaderIdx).toBeGreaterThan(popHeaderIdx);

    const popularModels = items.slice(popHeaderIdx + 1, restHeaderIdx).map(i => i.value);
    const restModels = items.slice(restHeaderIdx + 1).map(i => i.value);

    expect(popularModels).toContain('MT-07');
    expect(popularModels).toContain('Ténéré 700');
    expect(restModels).toContain('RD50');
});

test('advanced search and oglasi sidebar model dropdowns follow the same popular-first alphabetical grouping', async ({ page }) => {
    await page.goto('/iskanje');
    await page.locator('#make option[value="Volkswagen"]').first().waitFor({ state: 'attached', timeout: 10_000 });
    await page.evaluate(() => {
        const make = document.getElementById('make');
        make.value = 'Volkswagen';
        make.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.locator('#model option[value="ID.7"]').waitFor({ state: 'attached', timeout: 10_000 });
    const advOptions = await page.locator('#model option').evaluateAll(els =>
        els.map(o => ({ value: o.value, label: o.dataset.popularLabel === 'true', text: o.textContent.trim() }))
    );
    const firstHeader = advOptions.findIndex(o => o.label);
    const secondHeader = advOptions.findIndex((o, idx) => idx > firstHeader && o.label);
    expect(firstHeader).toBeGreaterThan(0);
    expect(secondHeader).toBeGreaterThan(firstHeader);
    const advPopular = advOptions.slice(firstHeader + 1, secondHeader).map(o => o.value);
    const advRest = advOptions.slice(secondHeader + 1).map(o => o.value);
    expect(advPopular).toContain('Golf');
    expect(advPopular).toContain('ID.7');
    expect(advRest).toContain('Corrado');
});
