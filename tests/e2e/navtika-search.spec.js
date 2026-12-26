import { test, expect } from '@playwright/test';
import { businesses, mockBusinesses } from './businessFixtures.js';
import { choose, listing, mockListings, PORTAL } from './listingFixtures.js';

test.use({ baseURL: PORTAL.navtika });
const query = page => new URL(page.url()).searchParams;

const boat = (number, make, model, data, columns) => listing('navtika', number, { category: 'colni', make, model, lengthM: 6, priceEur: 20000, ...data }, columns);
const boats = [
    boat(1, 'Bavaria', 'Sport 300', { subcategory: 'motorni-coln', bodyType: 'motorni-coln', fuel: 'Dizel', driveSystem: 'Stern Drive', engineBrand: 'Volvo Penta', engineCount: 2, powerKw: 220,
        hullMaterial: 'GRP (Stekloplastika)', lengthM: 9, beamM: 3, cabins: 2, berths: 4, engineHoursUsed: 400, priceEur: 90000, salePriceEur: 85000, year: 2018, ceCategory: 'A' }),
    boat(2, 'Zodiac', 'Pro 5', { category: 'gumenjaki', subcategory: 'rib', bodyType: 'rib', fuel: 'Bencin', driveSystem: 'Izvenkrmni', engineBrand: 'Yamaha', engineCount: 1, powerKw: 70, lengthM: 5, year: 2012 }),
    boat(3, 'Yamaha', 'F150', { category: 'izvenkrmni-motorji', subcategory: 'razred', bodyType: '50-150', lengthM: null, fuel: 'Bencin', powerKw: 110, callForPrice: true, priceEur: 0, year: 2021 }),
    boat(4, 'Lagoon', '42', { category: 'jadrnice', bodyType: 'katamaran', isRental: true, listingType: 'rental', rentalPricing: { perDay: null, perWeek: 4200, deposit: 2500, minDays: 7 }, priceEur: 4200 }),
];
const gear = (number, title, data) => listing('navtika', number, { itemType: 'part', category: 'deli', vehicleCategory: 'colni', make: '', model: '', year: null, ...data }, { item_type: 'parts', title, brand: data.brand, model: null });
const equipment = [
    gear(11, 'Garmin GPSMAP 923xsv', { brand: 'Garmin', partGroup: 'navigacija_elektronika', partType: 'gps_ploter', partTypeLabel: 'GPS ploter / chartplotter', condition: 'Novo', priceEur: 1290 }),
    gear(12, 'Lewmar sidro Delta 16 kg', { brand: 'Lewmar', partGroup: 'sidrna_oprema', partType: 'sidra', partTypeLabel: 'Sidra', priceEur: 240 }),
    gear(13, 'garmin VHF 215i AIS', { brand: 'garmin', partGroup: 'navigacija_elektronika', partType: 'vhf_radio', partTypeLabel: 'VHF radio', priceEur: 380 }),
];
const cards = page => page.locator('#carListingsContainer .listing-card .vehicle-title-make-model');

test('boat filters in the sidebar add up, can be removed one by one and survive Back', async ({ page }) => {
    await mockListings(page, { rows: boats });
    await page.goto('/oglasi?make=Bavaria&fuel=Dizel,Bencin&ce=A');
    await expect(cards(page)).toHaveText([/Bavaria Sport 300/]);
    await expect(page.locator('#activeExtraFilters')).toContainText('CE kategorija: A');
    await expect(page.locator('.sidebar-active-pills', { hasText: 'Bavaria' })).toBeVisible();

    await choose(page, 'sidebarYearFrom', '2015');
    expect([query(page).get('make'), query(page).get('yearFrom')]).toEqual(['Bavaria', '2015']);
    await page.locator('#activeMake .sidebar-pill-remove').click();
    // An outboard motor has no CE category, so it shows only once that filter is gone.
    await expect(cards(page)).toHaveText([/Bavaria/]);
    await page.locator('#activeExtraFilters .sidebar-pill-remove').click();
    await expect(cards(page)).toHaveText([/Bavaria/, /Yamaha/]);
    await choose(page, 'sidebarYearFrom', '');
    await expect(cards(page)).toHaveCount(3);
    await choose(page, 'sidebarBoatType', 'colni');
    await expect(cards(page)).toHaveText([/Bavaria/]);
    await page.locator('#sidebarResetBtn').click();
    await expect(cards(page)).toHaveCount(3);

    await page.locator('label:has(#sidebarNajemToggle)').click();
    await page.locator('label:has(#sidebarProdajaToggle)').click();
    await expect(cards(page)).toHaveText([/Lagoon 42/]);
    await expect(page.locator('#carListingsContainer .price-value')).toContainText('4.200');
    await expect(page.locator('#carListingsContainer .price-value')).toContainText('teden');
});

for (const [name, base] of Object.entries(PORTAL)) {
    test(`text in the address of the results is shown, never run (${name})`, async ({ page }) => {
        await mockListings(page);
        await page.addInitScript(() => { window.ran = 0; });
        const markup = '<img src=x onerror="window.ran++">';
        const values = Object.fromEntries(['make', 'model', 'variant', 'cat', 'vtype', 'bodyType', 'fuel', 'region', 'condition', 'engineMake', 'sort', 'color', 'ce'].map(filter => [filter, markup]));
        const named = JSON.stringify([{ make: markup, model: markup }]);
        for (const filters of [values, { make: markup }, { vehicles: named, excludedVehicles: named }]) {
            await page.goto(`${base}/oglasi?${new URLSearchParams(filters)}`);
            await expect(page.locator('.results-header h1, #resultsTitle, .ah-results-heading h1').first()).toBeVisible();
            await page.waitForTimeout(500);
            expect(await page.evaluate(() => window.ran), Object.keys(filters).join()).toBe(0);
        }
    });

    test(`vehicles in the address of the advanced search are shown, never run (${name})`, async ({ page }) => {
        await mockListings(page);
        await page.addInitScript(() => { window.ran = 0; });
        const markup = '<img src=x onerror="window.ran++">', named = JSON.stringify([{ make: markup, model: markup, variant: `${markup} 2`, linija: markup }]);
        await page.goto(`${base}/iskanje?${new URLSearchParams({ vehicles: named, excludedVehicles: named })}`);
        await expect(page.locator('.vec-info')).toHaveText([/<img src=x/, /<img src=x/]);
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => window.ran)).toBe(0);
    });
}


test('the financing terms of a boat take the keyboard and give it back', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const row = boat(5, 'Bavaria', 'Cruiser 34', { category: 'jadrnice', leasingConditions: 'Polog 20 %, obroki do 84 mesecev.' });
    await mockListings(page, { rows: [row] });
    await page.goto(`/oglas?id=${row.id}`);
    const button = page.locator('#btnShowLeasing');
    await button.click();
    const terms = page.getByRole('dialog', { name: 'Financiranje' });
    await expect(terms).toContainText('Polog 20 %, obroki do 84 mesecev.');
    await expect(page.locator('#btnCloseLeasingModal')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(terms).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(button).not.toBeFocused();
    expect(errors).toEqual([]);
});

test('cards and the comparison show the entered price and facts', async ({ page }) => {
    await mockListings(page, { rows: boats, signedIn: true });
    await page.goto('/oglasi');
    await expect(cards(page)).toHaveCount(3);
    const prices = page.locator('#carListingsContainer .price-value');
    await expect(prices.nth(0)).toContainText('85.000');
    await expect(prices.nth(2)).toHaveText(/Cena na vpogled/);

    const compare = page.locator('#carListingsContainer .listing-compare-btn');
    for (const index of [0, 2]) {
        await compare.nth(index).dispatchEvent('click');
        await expect(compare.nth(index)).toHaveClass(/active/);
    }
    await page.goto('/primerjava');
    const table = page.locator('#app-container');
    for (const text of ['Bavaria', 'Sport 300', '85.000', '400 h', 'Yamaha', 'Cena na vpogled']) await expect(table).toContainText(text);
    await expect(table).not.toContainText('[object Object]');
    await expect(table).not.toContainText(/(^|\s)0 €/);
});

test('the print sheet of a boat holds what its seller entered', async ({ page }) => {
    await mockListings(page, { rows: boats.slice(0, 1), signedIn: true });
    await page.addInitScript(() => { window.printed = 0; window.print = () => { window.printed++; }; });
    await page.goto('/dashboard');
    await page.locator('.print-listing-btn').first().click();
    await expect.poll(() => page.evaluate(() => window.printed)).toBe(1);
    const sheet = page.locator('#print-template');
    for (const text of ['Bavaria', '85.000', '2018', '9']) await expect(sheet).toContainText(text);
    await expect(sheet).not.toContainText(/undefined|null|NaN/);
});

test('removing a boat is asked in a window for the keyboard and a refusal is not silent', async ({ page }) => {
    const server = await mockListings(page, { rows: boats.slice(0, 1), signedIn: true });
    await page.goto('/dashboard');
    const remove = page.locator('.delete-listing-btn').first();
    const ask = page.getByRole('dialog', { name: 'Odstranim oglas?' });

    await remove.press('Enter');
    await expect(ask.getByRole('button', { name: 'Prekliči' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    await expect(remove).toBeFocused();

    await remove.press('Enter');
    server.refusing = true;
    await ask.getByRole('button', { name: 'Da, plovilo je prodano' }).click();
    await expect(page.locator('#toast-container')).toContainText('Oglasa ni bilo mogoče odstraniti');
    server.refusing = false;
    await ask.getByRole('button', { name: 'Da, plovilo je prodano' }).click();
    await expect(ask).toHaveCount(0);
    expect(server.writes).toEqual([{ status: 'sold' }]);
});

for (const [name, base] of Object.entries(PORTAL)) {
    test(`a printed page holds its text (${name})`, async ({ page }) => {
        await mockListings(page, { rows: [listing(name, 1, { category: name === 'avto' ? 'avto' : 'colni', make: 'Elan', model: '210', priceEur: 20000 })] });
        for (const path of ['/pogoji', '/oglas?id=aaaaaaaa-aaaa-4aaa-8aaa-000000000001']) {
            await page.emulateMedia({ media: 'screen' });
            await page.goto(base + path);
            const heading = page.locator('#app-container h1').first();
            await expect(heading).toBeVisible();
            await page.emulateMedia({ media: 'print' });
            await expect(heading, path).toBeVisible();
        }
    });
}

test('filters travel from the home page to the advanced search and back from the results', async ({ page }) => {
    await mockListings(page, { rows: boats });
    await page.goto('/');
    await choose(page, 'nav-home-cat', 'colni');
    await expect(page.locator('#nav-home-make option[value="Bavaria"]')).toHaveCount(1);
    await choose(page, 'nav-home-make', 'Bavaria');
    await page.fill('#nav-home-price-to', '150000');
    await page.locator('#navHomeAdvLink').click();

    const form = page.locator('#advancedSearchForm');
    const chosen = page.locator('#vehicleCards');
    await expect(chosen).toContainText('Bavaria');
    await expect(form.locator('[name="priceTo"]')).toHaveValue('150.000 €');
    await form.locator('input[name="fuel"][value="Dizel"]').evaluate(input => input.click());
    await form.locator('button[type="submit"]').first().click();
    await expect(cards(page)).toHaveText([/Bavaria Sport 300/]);
    expect([query(page).get('cat'), query(page).get('fuel'), query(page).get('priceTo')]).toEqual(['colni', 'Dizel', '150000']);

    await page.goBack();
    await expect(chosen).toContainText('Bavaria');
    await expect(form.locator('input[name="fuel"][value="Dizel"]')).toBeChecked();
    await form.locator('button[type="reset"]').click();
    await expect(chosen).not.toContainText('Bavaria');
    await expect(form.locator('[name="priceTo"]')).toHaveValue('');
});

test('a remembered section of the boat search returns on the next visit', async ({ page }) => {
    await mockListings(page);
    await page.goto('/iskanje?cat=colni');
    const remember = page.locator('.remember-check[data-category="navtika_osnovni"]');
    const priceTo = page.locator('#nv-priceTo');
    await priceTo.fill('50000');
    await remember.evaluate(box => box.click());
    await page.locator('#advancedSearchForm input[name="condition"][value="Novo"]').evaluate(input => input.click());
    await page.goto('/iskanje?cat=colni');
    await expect(remember).toBeChecked();
    await expect(priceTo).toHaveValue('50.000 €');
    await expect(page.locator('#advancedSearchForm input[name="condition"][value="Novo"]')).toBeChecked();
    await remember.evaluate(box => box.click());
    await page.goto('/iskanje?cat=colni');
    await expect(remember).not.toBeChecked();
    await expect(priceTo).toHaveValue('');
});

test('equipment is found behind many newer boats, and a failed search can be repeated', async ({ page }) => {
    const newer = Array.from({ length: 60 }, (_, index) => boat(100 + index, 'Bavaria', 'Sport 300', {}));
    const database = await mockListings(page, { rows: [...newer, ...equipment] });
    database.failing = true;
    await page.goto('/gume-in-deli');
    await page.locator('[data-cat="navigacija_elektronika"]').click();
    await page.locator('#navOpremaSearch').click();
    const retry = page.locator('#gdLoadError button', { hasText: 'Poskusi znova' });
    await expect(retry).toBeVisible();
    database.failing = false;
    await retry.click();
    const titles = page.locator('.gd-card-title');
    await expect(titles).toHaveText(['Garmin GPSMAP 923xsv', 'garmin VHF 215i AIS']);
    await expect(page.locator('#gdLoadError')).toBeEmpty();

    // Sellers type the brand themselves; one spelling finds them all.
    await choose(page, 'fPartBrand', 'Garmin');
    await expect(titles).toHaveCount(2);
    await page.locator('#fPriceTo').fill('500');
    await expect(titles).toHaveText(['garmin VHF 215i AIS']);
    await page.locator('.gd-card').first().click();
    await expect(page).toHaveURL(/\/oglas\?id=/);
    await page.goBack();
    await expect(titles).toHaveText(['garmin VHF 215i AIS']);
    await page.locator('#gdReset').click();
    await expect(titles).toHaveCount(3);
});

test('equipment filters open on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockListings(page, { rows: equipment });
    await page.goto('/gume-in-deli?partGroup=');
    await expect(page.locator('.gd-card')).toHaveCount(3);
    await page.locator('#mobileFilterToggle').click();
    await expect(page.locator('#fPriceTo')).toBeInViewport();
    await page.locator('.gd-chips .adv-chip', { hasText: 'Novo' }).click();
    await page.locator('#filterSheetApply').click();
    await expect(page.locator('.gd-card-title')).toHaveText(['Garmin GPSMAP 923xsv']);
    await expect(page.locator('#fPriceTo')).not.toBeInViewport();
});

test('the map page lists the businesses without the map, and a known location hides none of them', async ({ page, context }) => {
    const [, yard] = businesses;
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 46.05, longitude: 14.5 });
    await mockListings(page, { rows: [] });
    await mockBusinesses(page, { list: ['Maribor', 'Koper', 'Ljubljana'].map((city, i) => ({ ...yard, id: businesses[i].id, platform: 'navtika', name: `Marina ${city}`, data: { ...yard.data, location: { city } } })) });
    await page.route(/unpkg\.com\/leaflet/, route => route.abort());
    await page.setViewportSize({ width: 390, height: 844 });
    const names = page.locator('.biz-card-name');

    await page.goto('/zemljevid');
    await expect(names).toHaveText(['Marina Ljubljana', 'Marina Koper', 'Marina Maribor']);
    await expect(names.first()).toBeVisible();
    await expect(page.locator('#businessMap')).toContainText('Podjetja so na seznamu');

    await page.locator('#mapFiltersToggle').click();
    await page.locator('label[for="dist20"]').click();
    await expect(names).toHaveText(['Marina Ljubljana']);
    await expect(page.locator('#activeFiltersCount')).toHaveText('1');

    // The controls of a page opened again are empty, so nothing may be hidden either.
    await page.evaluate(() => window.navigateTo('/o-nas'));
    await expect(names).toHaveCount(0);
    await page.goBack();
    await expect(names).toHaveCount(3);
    await expect(page.locator('#distAny')).toBeChecked();
    await expect(page.locator('#activeFiltersCount')).toBeHidden();
});
