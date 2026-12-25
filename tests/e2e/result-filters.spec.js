import { test, expect } from '@playwright/test';
import { businesses, mockBusinesses } from './businessFixtures.js';
import { choose, listing, mockListings, PORTAL, seller } from './listingFixtures.js';

const cards = page => page.locator('#carListingsContainer .listing-card');
const query = page => new URL(page.url()).searchParams;
const chip = (page, name, value) => page.locator(`#sidebarFiltersForm label:has(input[name="${name}"][value="${value}"])`);
const dealer = platform => [{ ...businesses[1], id: seller, owner_id: seller, platform }];

const car = (number, model, data) => listing('avto', number, { category: 'avto', make: 'BMW', model, bodyType: 'Limuzina', fuel: 'Dizel', transmission: 'Ročni', color: 'Bela', mileageKm: 90000, powerKw: 110, priceEur: 15000, ...data });
const cars = [
    car(1, '320d', {}),
    car(2, 'X1', { bodyType: 'Terensko', condition: 'Novo', mileageKm: 0, mileage: 0, color: 'Vijolična', priceEur: 42000 }),
    car(3, '330e', { fuel: 'Hibrid', hybridType: 'PlugIn', transmission: 'Avtomatski', condition: 'Razstavno vozilo', priceEur: 48000 }),
    car(4, '2002', { fuel: 'Petrol', condition: 'Starodobnik', engineConfig: 'V8', mileageKm: 40000, color: 'Rdeča' }),
];

test('a dealer page lists the whole stock, also a new car with 0 km, and follows its filters', async ({ page }) => {
    await mockListings(page, { rows: cars });
    await mockBusinesses(page, { list: dealer('avto') });
    await page.goto(`/poslovni-profil?id=${seller}`);
    await expect(cards(page)).toHaveCount(4);
    await page.locator('.adv-accordion:has(input[name="condition"]) .adv-acc-trigger').click();
    for (const [value, model] of [['Novo', 'X1'], ['Razstavno', '330e']]) {
        await chip(page, 'condition', value).click();
        await expect(cards(page)).toHaveCount(1);
        await expect(cards(page)).toContainText(model);
        await chip(page, 'condition', value).click();
        await expect(cards(page)).toHaveCount(4);
    }
    await choose(page, 'sidebarColor', 'Drugo');
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText('X1');
    expect(query(page).get('id')).toBe(seller);
});

test('a dealer page of MojaNavtika lists boats and gear with the boat filters', async ({ page }) => {
    await mockListings(page, { rows: [
        listing('navtika', 1, { category: 'colni', make: 'Bavaria', model: 'Sport 300', bodyType: 'motorni-coln', lengthM: 9, mileage: 0, mileageKm: 0, engineHoursUsed: 0, priceEur: 90000 }),
        listing('navtika', 2, { category: 'jadrnice', make: 'Lagoon', model: '42', bodyType: 'katamaran', lengthM: 12.8, priceEur: 300000 }),
        listing('navtika', 3, { itemType: 'part', category: 'deli', make: '', model: '', year: null, brand: 'Garmin', partType: 'gps_ploter', partTypeLabel: 'GPS ploter', condition: 'Novo', priceEur: 1290 }, { item_type: 'parts', title: 'Garmin GPSMAP 923xsv' }),
    ] });
    await mockBusinesses(page, { list: dealer('navtika') });
    await page.goto(`${PORTAL.navtika}/poslovni-profil?id=${seller}`);
    await expect(cards(page)).toHaveCount(3);
    await choose(page, 'sidebarBoatType', 'jadrnice');
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText('Lagoon 42');
    await page.locator('#sidebarResetBtn').click();
    await expect(cards(page)).toHaveCount(3);
    // Gear has a price and a condition, but no length, engine or berths.
    await page.goto(`${PORTAL.navtika}/poslovni-profil?id=${seller}&priceTo=5000`);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText('Garmin GPSMAP 923xsv');
});

test('one change in the sidebar keeps the choices of the advanced search', async ({ page }) => {
    await mockListings(page, { rows: cars });
    const chosen = { cat: 'avto', condition: 'Starodobnik', color: 'Rdeča,Vijolična', engineConfig: 'V-Engine,V8', mileageTo: '45000' };
    await page.goto(`/oglasi?${new URLSearchParams(chosen)}`);
    await expect(cards(page)).toHaveCount(1);
    await expect(page.locator('#sidebarEngineConfig option:checked')).toHaveText('V-motor, V8');
    await choose(page, 'sidebarYearFrom', '2015');
    await expect.poll(() => query(page).get('yearFrom')).toBe('2015');
    for (const [name, value] of Object.entries(chosen)) expect(query(page).get(name), name).toBe(value);
    await expect(cards(page)).toHaveCount(1);
    await page.locator('.active-filter-chip[data-key="color"][data-val="Rdeča"]').click();
    await expect.poll(() => query(page).get('color')).toBe('Vijolična');
    await expect(page.locator('#sidebarColor option:checked')).toHaveText('Vijolična');
});

test('a card names the company that sells, and only says that a person does', async ({ page }) => {
    await mockListings(page, { rows: [
        car(1, 'X3', { variant: 'X3 M40i', sellerType: 'business', contact: { name: 'Avtohiša Vzorec' } }),
        car(2, 'X5', { sellerType: 'private', contact: { name: 'Janez Novak' } }),
    ] });
    await page.goto('/oglasi');
    const sellers = page.locator('#carListingsContainer .ah-seller-name');
    await expect(sellers).toHaveCount(2);
    expect((await sellers.allTextContents()).sort()).toEqual(['Avtohiša Vzorec', 'Zasebni prodajalec']);
    await choose(page, 'sidebarSellerType', 'dealer');
    await expect(sellers).toHaveText(['Avtohiša Vzorec']);
    await cards(page).first().getByRole('link', { name: 'BMW X3' }).first().click();
    await expect(page.locator('#listingPage h1').first()).toHaveText('BMW X3');
    await expect(page.locator('#prodajalec')).toContainText(/Avtohiša Vzorec\s*Podjetje/);
});

test('a tyre goes by its size and is compared with tyres, a car with cars', async ({ page }) => {
    const tyre = (number, brand, tireSize, priceEur) => listing('avto', number, { itemType: 'tire', category: 'avto', make: '', brand, tireSize, tireSeason: 'zimske', tireCount: 4, priceEur },
        { item_type: 'parts', title: `${brand} ${tireSize}`, model: null, year: 2024 });
    const rows = [car(1, 'X3', {}), car(2, 'X5', {}), tyre(3, 'Michelin', '205/55 R16', 40), tyre(4, 'Goodyear', '225/45 R17', 35)];
    await mockListings(page, { rows });
    const similar = page.locator('#similarGrid .lp-similar-title');
    await page.goto('/oglas?id=' + rows[2].id);
    await expect(page.locator('#listingPage h1').first()).toHaveText('Michelin 205/55 R16');
    // The year in the row is the year of publishing: the form does not ask for one.
    await expect(page.locator('.lp-title-card')).not.toContainText('2024');
    await expect(similar).toHaveText(['Goodyear 225/45 R17']);
    await expect(page.locator('#similarGrid')).toContainText(/35\s€ \/ kos/);
    await page.goto('/oglas?id=' + rows[0].id);
    await expect(similar).toHaveText(['BMW X5']);
});

test('the sidebar shows a chosen kind of hybrid and lets go of it together with the hybrids', async ({ page }) => {
    await mockListings(page, { rows: cars });
    await page.goto('/oglasi?cat=avto&fuel=Plug-in+hibrid');
    await expect(cards(page)).toHaveCount(1);
    await expect(chip(page, 'fuel', 'Hibrid').locator('input')).toBeChecked();
    await expect(chip(page, 'fuel', 'Plug-in hibrid').locator('input')).toBeChecked();
    await page.locator('#sidebarFuelHibrid').evaluate(input => input.click());
    await expect(cards(page)).toHaveCount(4);
    expect(query(page).get('fuel')).toBeNull();
});

test('lorries, machines and motorcycles are chosen by their own types', async ({ page }) => {
    const other = (number, category, bodyType) => car(number, `${bodyType} ${number}`, { category, bodyType });
    await mockListings(page, { rows: [...cars, other(11, 'gospodarska', 'Tovorna'), other(12, 'mehanizacija', 'Gradbena'), other(13, 'moto', 'Adventure'), other(14, 'moto', 'Skuter')] });
    for (const [cat, type, all] of [['gospodarska', 'Tovorna', 2], ['gospodarska', 'Gradbena', 2], ['mehanizacija', 'Gradbena', 1], ['moto', 'Adventure', 2]]) {
        await page.goto(`/oglasi?cat=${cat}`);
        await expect(cards(page)).toHaveCount(all);
        await expect(page.locator('#sidebarBodyType option[value="Limuzina"]')).toHaveCount(0);
        await choose(page, 'sidebarBodyType', type);
        await expect(cards(page)).toHaveCount(1);
        await expect(cards(page)).toContainText(type);
    }
    await page.goto('/oglasi?cat=avto');
    await expect(page.locator('#sidebarBodyType option[value="Limuzina"]')).toHaveCount(1);
});
