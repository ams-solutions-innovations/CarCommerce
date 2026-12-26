import { test, expect } from '@playwright/test';
import { choose, listing, mockListings, photo, PORTAL } from './listingFixtures.js';

const picture = 'https://photos.example.test/a.png';
const images = { exterior: [picture], interior: [] };
// What every seller can add, whatever they sell.
const extras = {
    images, color: 'Modra', colorType: 'metallic', firstRegistration: '2020-05', previousOwnersCount: 3, sellerNote: 'Kličite popoldne.',
    priceEur: 24900, salePriceEur: 22900, priceIsFinal: true,
};
const engine = {
    fuel: 'Dizel', transmission: 'Ročni', driveType: 'AWD / 4x4', engineCc: 1995, engineConfig: 'I4', powerKw: 103, co2: 137, emissionClass: 'Euro 6',
    fuelL100km: 5.7, fuelL100kmCombined: 5.7, fuelL100kmCity: 6.9, fuelL100kmHighway: 4.8, towingKg: 1500,
};
const boat = {
    fuel: 'Dizel', engineCc: 1995, powerKw: 103, engineHoursUsed: 310, lengthM: 8.65, beamM: 2.95, draughtM: 0.85, hullMaterial: 'Aluminij', engineCount: 2,
    driveSystem: 'Stern Drive', engineBrand: 'Yamaha', maxSpeedKn: 37, fuelTankL: 215, waterTankL: 95, cabins: 0, berths: 2,
};
const kinds = {
    avto: {
        car: { category: 'avto', subcategory: 'Terensko', bodyType: 'Terensko', make: 'Toyota', model: 'RAV4', mileageKm: 110000, doorsCount: 5, seatsCount: 5, condition: 'Razstavno vozilo', ...engine,
            origin: 'DE', trailerCoupling: 'Snemljiva', warrantyIncluded: true, warrantyMonths: 12, factoryWarranty: true,
            location: { country: 'SI', region: 'Gorenjska', city: 'Vas pod goro' } },
        electric: { category: 'avto', subcategory: 'Limuzina', bodyType: 'Limuzina', make: 'Tesla', model: 'Model 3', mileageKm: 0, condition: 'Novo', fuel: 'Elektrika', driveType: 'RWD (zadnji)', powerKw: 208,
            batteryKwh: 77, rangeKm: 433, batteryHealth: 96, consumptionKwh100: 16.6, chargeAcKw: 11, chargeDcKw: 170, chargeTimeMinutes: 28, connectors: ['CCS2'], connector: 'CCS2' },
        motorcycle: { category: 'moto', subcategory: 'SportniTourer', bodyType: 'SportniTourer', make: 'Yamaha', model: 'Tracer 7', mileageKm: 12000, ...engine, engineConfig: 'I3', motoDrivetrain: 'veriga', powerKw: 35, a2Eligible: true },
        truck: { category: 'gospodarska', subcategory: 'Tovorna', bodyType: 'Tovorna', make: 'Iveco', model: 'Stralis', mileageKm: 640000, ...engine, specs: { gvwKg: 18000, axleConfig: '4x2', truckCabType: 'Spalna1' } },
        machine: { category: 'mehanizacija', subcategory: 'Vilicarji', bodyType: 'Vilicarji', make: 'Toyota Forklift', model: 'Traigo', mileageKm: 0, engineHours: 4200, ...engine, specs: { liftCapacityKg: 2500, mastType: 'Triplex' } },
        caravan: { category: 'prosti-cas', subcategory: 'PocitniiskaPrikolica', bodyType: 'PocitniiskaPrikolica', make: 'Adria', model: 'Action', specs: { gvwKg: 1500, berths: 4 } },
    },
    navtika: {
        boat: { category: 'colni', subcategory: 'motorni-coln', bodyType: 'Gliser', make: 'Bavaria', model: 'Voyager 45', ...boat, ceCategory: 'B', maxPersons: 8, euVatPaid: true, withTrailer: true },
        sailboat: { category: 'jadrnice', subcategory: 'jadrnica', bodyType: 'jadrnica', make: 'Bavaria', model: 'Voyager 45', ...boat, driveSystem: 'Saildrive', engineCount: 1, cabins: 3, keelType: 'Plitva', mainsailType: 'NavijalnoJambor' },
        'jet ski': { category: 'jet-ski', subcategory: 'SedeciJetSki', bodyType: 'SedeciJetSki', make: 'Yamaha', model: 'FX Cruiser', fuel: 'Bencin (4-taktni)', powerKw: 132, engineHoursUsed: 45, lengthM: 3.58, jetSkiSeats: '3', supercharged: 'Kompresor' },
        'outboard motor': { category: 'izvenkrmni-motorji', subcategory: 'razred', bodyType: '50-150', make: 'Yamaha', model: 'F100', fuel: 'Bencin', engineCc: 1832, powerKw: 74, engineHoursUsed: 0, driveSystem: 'Izvenkrmni',
            stroke: '4-taktni', shaftLength: 'XL', startType: 'Elektricni', controlType: 'Daljinsko', trimType: 'PowerTrim' },
        inflatable: { category: 'gumenjaki', subcategory: 'rib', bodyType: 'RibKonzola', make: 'Zodiac', model: 'Pro 5', ...boat, driveSystem: 'Izvenkrmni', hullMaterial: 'Hypalon', tubeMaterial: 'Hypalon', floorType: 'RIB_GRP' },
        equipment: { itemType: 'part', category: 'deli', vehicleCategory: 'colni', make: '', model: '', brand: 'Garmin', partGroup: 'navigacija_elektronika', partType: 'gps_ploter', partTypeLabel: 'GPS ploter / chartplotter', oemNumber: '010-02321-02', condition: 'Novo' },
    },
};

const heading = page => page.locator('#clStepContainer .cl-step-title').first();
const forward = page => page.locator('#clStepContainer [data-photo-next], #clStepContainer .cl-nav .cl-btn--primary').first();

/** Through all steps to the review, touching nothing. */
async function toReview(page) {
    const review = page.locator('#btnRevNext');
    await expect(heading(page)).toBeVisible();
    for (let step = 0; step < 12 && !await review.isVisible(); step++) {
        const title = await heading(page).textContent();
        await forward(page).click();
        await expect(heading(page)).not.toHaveText(title);
    }
    await expect(review).toBeVisible();
}

for (const [portal, types] of Object.entries(kinds)) {
    for (const [name, own] of Object.entries(types)) {
        test(`saving an edited listing without a change stores the same (${name})`, async ({ page }) => {
            const part = own.itemType === 'part';
            // Equipment has no first registration, owners or colour.
            const row = listing(portal, 1, { ...extras, ...(part && { firstRegistration: '', previousOwnersCount: null, color: '', colorType: 'solid' }), ...own },
                { images: [picture], ...(part ? { item_type: 'parts', title: 'Garmin GPS ploter / chartplotter' } : {}) });
            const { writes } = await mockListings(page, { rows: [row], signedIn: true });
            await page.goto(`${PORTAL[portal]}/novi-oglas?edit=${row.id}`);
            await toReview(page);
            await page.locator('#btnRevNext').click();
            await expect.poll(() => writes.length).toBe(1);
            const { data, ...columns } = writes[0];
            // An equipment row keeps the family it belongs to under `category`.
            expect(data).toMatchObject(part ? { ...row.data, category: data.category } : row.data);
            expect(columns).toMatchObject({ title: row.title, description: row.description, brand: row.brand, price: row.price, images: [picture] });
            // The form does not ask for the year of equipment, so it leaves the stored one alone.
            expect(columns.year).toBe(part ? undefined : row.year);
        });
    }
}

test('boat equipment is published with what the seller entered', async ({ page }) => {
    const { writes } = await mockListings(page, { signedIn: true });
    await page.goto(`${PORTAL.navtika}/novi-oglas`);
    await page.locator('#typeParts').click();
    await choose(page, 'fPartGroup', 'sidrna_oprema');
    await choose(page, 'fPartType', 'sidra');
    await page.fill('#fPartBrand', 'Lewmar');
    await page.fill('#fOem', '0057916');
    await forward(page).click();
    await page.locator('#fileInput').setInputFiles(photo);
    await expect(page.locator('.cl-thumb')).toHaveCount(1);
    await forward(page).click();
    await page.fill('#fDesc', 'Pocinkano sidro Delta, 16 kg, uporabljeno eno sezono.');
    await forward(page).click();
    await page.fill('#fPrice', '240');
    await forward(page).click();
    await choose(page, 'fCountry', 'SI');
    await choose(page, 'fRegion', 'Obalno-kraška');
    await page.fill('#fContactName', 'Prodajalec Test');
    await toReview(page);
    await expect(page.locator('#clStepContainer')).toContainText('Lewmar');
    await page.locator('#btnRevNext').click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toMatchObject({
        platform: 'navtika', itemType: 'parts', brand: 'Lewmar', price: 240, title: 'Lewmar Sidra',
        data: { itemType: 'part', vehicleCategory: 'colni', partGroup: 'sidrna_oprema', partType: 'sidra', partTypeLabel: 'Sidra', oemNumber: '0057916', location: { country: 'SI', region: 'Obalno-kraška' } },
    });
});

test('a private seller states the warranty, and nonsense is not accepted', async ({ page }) => {
    const row = listing('avto', 1, { ...extras, ...kinds.avto.motorcycle }, { images: [picture] });
    const { writes } = await mockListings(page, { rows: [row], signedIn: true });
    await page.goto(`${PORTAL.avto}/novi-oglas?edit=${row.id}`);
    while (!await page.locator('#fPrice').isVisible()) {
        const title = await heading(page).textContent();
        // While the makes load, a card with the same title stands in for the step.
        await forward(page).waitFor();
        if (await page.locator('#fMotoDrive').count()) {
            await expect(page.locator('#fDrive, #fTowBar')).toHaveCount(0);
            await choose(page, 'fMotoDrive', 'kardan');
            await choose(page, 'fEngineConfig', 'V2 90°');
        }
        if (await page.locator('#fOrigin').count()) await choose(page, 'fOrigin', 'IT');
        await forward(page).click();
        await expect(heading(page)).not.toHaveText(title);
    }
    await expect(page.locator('#fWarrantyMonths')).toBeHidden();
    await page.locator('#fWarranty').check();
    await page.locator('#fWarrantyMonths').fill('0');
    await forward(page).click();
    await expect(page.locator('.cl-warranty')).toBeVisible();
    await expect(page.locator('#fWarrantyMonths')).toHaveClass(/cl-input--error/);
    await page.locator('#fWarrantyMonths').fill('24');
    await page.locator('#fFactoryWarranty').check();
    await toReview(page);
    await expect(page.locator('#clStepContainer')).toContainText('24 mes., tovarniška');
    await page.locator('#btnRevNext').click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].data).toMatchObject({
        origin: 'IT', motoDrivetrain: 'kardan', engineConfig: 'V2 90°', warrantyIncluded: true, warrantyMonths: 24, factoryWarranty: true,
    });
});

test('tyres are priced by the piece and the form adds up the set', async ({ page }) => {
    const tyres = { itemType: 'tire', category: 'avto', vehicleCategory: 'avto', make: '', model: '', year: null, brand: 'Michelin', tireSize: '205/55 R16', tireWidth: 205, tireAspect: 55, tireRim: 16, tireSeason: 'zimske', tireCount: 4, priceEur: 40 };
    const row = listing('avto', 1, { ...tyres, images }, { images: [picture], item_type: 'parts', title: 'Michelin 205/55 R16' });
    const { writes } = await mockListings(page, { rows: [row], signedIn: true });
    await page.goto(`${PORTAL.avto}/novi-oglas?edit=${row.id}`);
    await expect(heading(page)).toHaveText('Podatki o pnevmatiki');
    while (!await page.locator('#fPrice').isVisible()) {
        const title = await heading(page).textContent();
        await forward(page).click();
        await expect(heading(page)).not.toHaveText(title);
    }
    const set = page.locator('#fSetPriceHint');
    await expect(page.getByLabel('Cena za kos')).toHaveValue('40');
    await expect(set).toHaveText('Komplet 4×: 160 €');
    await page.getByLabel('Cena za kos').fill('1250');
    await expect(set).toHaveText('Komplet 4×: 5.000 €');
    await page.locator('#fHasSalePrice').check();
    await page.fill('#fSalePrice', '1000');
    await expect(page.locator('#fSetSalePriceHint')).toHaveText('Komplet 4×: 4.000 €');
    await expect(set).toHaveText('Komplet 4×: 5.000 €');
    await page.locator('#fHasSalePrice').uncheck();
    await expect(page.locator('#fSetSalePriceHint')).toBeHidden();
    await toReview(page);
    await expect(page.locator('#clStepContainer')).toContainText(/Cena za kos\s*1\.250 €\s*Komplet 4×\s*5\.000 €/);
    await page.locator('#btnRevNext').click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toMatchObject({ price: 1250, data: { priceEur: 1250, tireCount: 4 } });
});

test('a refused change leads back to the review with everything the seller typed', async ({ page }) => {
    const row = listing('navtika', 1, { ...extras, ...kinds.navtika.boat }, { images: [picture] });
    const server = await mockListings(page, { rows: [row], signedIn: true });
    server.refusing = true;
    await page.goto(`${PORTAL.navtika}/novi-oglas?edit=${row.id}`);
    await forward(page).click();
    await page.fill('#fLength', '9,2');
    await toReview(page);
    await page.locator('#btnRevNext').click();
    await expect(page.locator('#clStepContainer [role="alert"]')).toContainText('Objava je zavrnjena.');
    server.refusing = false;
    await page.locator('#btnBackToReview').click();
    await page.locator('#btnRevNext').click();
    await expect.poll(() => server.writes.length).toBe(1);
    expect(server.writes[0].data.lengthM).toBe(9.2);
});

for (const [portal, base] of Object.entries(PORTAL)) {
    test(`a listing page shows what was entered and nothing else (${portal})`, async ({ page }) => {
        const own = portal === 'avto' ? { category: 'avto', bodyType: 'Karavan', make: 'Škoda', model: 'Octavia' } : { category: 'colni', bodyType: 'Gliser', make: 'Elan', model: 'Power 42' };
        const rows = [
            listing(portal, 1, { ...own, condition: 'Razstavno vozilo', callForPrice: true, priceEur: 0, previousOwnersCount: 5, sellerNote: 'Kličite popoldne.', warrantyIncluded: true }),
            listing(portal, 2, { ...own, priceEur: 12900 }),
        ];
        await mockListings(page, { rows });
        const content = page.locator('#listingPage');
        await page.goto(`${base}/oglas?id=${rows[0].id}`);
        for (const text of ['Cena na vpogled', 'Demo', '5 ali več', 'Kličite popoldne.', 'garancija']) await expect(content).toContainText(text);
        await expect(content).not.toContainText(/(^|\s)0\s?€|undefined|NaN/);
        await page.goto(`${base}/oglas?id=${rows[1].id}`);
        await expect(content).toContainText(/12\.900/);
        await expect(content).not.toContainText(/lastnik|garancija|Poštena cena|Odlična vrednost|undefined|NaN/i);
    });

    test(`a listing that is gone leads on, a failed request can be repeated (${portal})`, async ({ page }) => {
        const row = listing(portal, 1, { ...Object.values(kinds[portal])[0], ...extras });
        const server = await mockListings(page, { rows: [row] });
        server.failing = true;
        await page.goto(`${base}/oglas?id=${row.id}`);
        const retry = page.getByRole('button', { name: 'Poskusi znova' });
        await expect(retry).toBeVisible();
        await expect(page.locator('#listingPage')).not.toContainText('{errorId}');
        server.failing = false;
        await retry.click();
        await expect(page.locator('#listingPage h1').first()).toContainText(row.brand);

        await page.goto(`${base}/oglas?id=aaaaaaaa-aaaa-4aaa-8aaa-000000000099`);
        await expect(page.locator('#listingPage')).toContainText('ni več objavljen');
        await page.getByRole('button', { name: 'Vsi oglasi' }).click();
        await expect(page).toHaveURL(/\/oglasi$/);
    });
}

test('a listing page states when it was published and that a company sells', async ({ page }) => {
    const car = { category: 'avto', bodyType: 'Karavan', make: 'Škoda', model: 'Octavia', priceEur: 12900 };
    const rows = [listing('avto', 1, { ...car, sellerType: 'business', contact: { name: 'Vulkanizer Vzorec' } }), listing('avto', 2, car, { created_at: null })];
    await mockListings(page, { rows });
    const open = row => page.goto(`${PORTAL.avto}/oglas?id=${row.id}`);
    const line = page.locator('.lp-title-meta');
    const company = page.locator('#prodajalec');
    await open(rows[0]);
    await expect(line).toHaveText('2020 · Objavljeno 20. dec. 2026');
    await expect(company).toContainText(/Vulkanizer Vzorec\s*Podjetje/);
    await open(rows[1]);
    await expect(line).toHaveText('2020');
    await expect(company).not.toContainText('Podjetje');
    await page.evaluate(() => localStorage.setItem('avto_lang', 'en'));
    await open(rows[0]);
    await expect(line).toHaveText('2020 · Posted 20 Dec 2026');
    await expect(company).toContainText(/Vulkanizer Vzorec\s*Company/);
});

test('a rental card shows what the owner entered and a failed request can be repeated', async ({ page }) => {
    const rental = { ...kinds.avto.car, isRental: true, listingType: 'rental', priceEur: 45, rentalPricing: { perDay: 45, perWeek: 280, deposit: null, minDays: null } };
    const server = await mockListings(page, { rows: [listing('avto', 1, rental)] });
    server.failing = true;
    await page.goto(`${PORTAL.avto}/najem`);
    const retry = page.getByRole('button', { name: 'Poskusi znova' });
    await expect(retry).toBeVisible();
    server.failing = false;
    await retry.click();
    const card = page.locator('.rental-card');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('135 €');
    await page.locator('.rental-quick-day-btn[data-days="7"]').click();
    await expect(card).toContainText('280 €');
    for (const claim of ['arščin', 'km/dan', 'kasko', 'Preverjen']) await expect(card).not.toContainText(claim);
});

test('the reminder about a draft opens it without a second question and only in the tab that holds it', async ({ page, context }) => {
    const address = `${PORTAL.navtika}/kontakt`;
    const reminder = tab => tab.getByRole('dialog', { name: 'Nadaljujte, kjer ste ostali' });
    const asked = [];
    page.on('dialog', dialog => { asked.push(dialog.message()); return dialog.dismiss(); });
    await mockListings(page);
    await page.goto(address);
    await page.evaluate(draft => {
        sessionStorage.setItem('navtika_seller_draft_guest', JSON.stringify(draft));
        localStorage.setItem('navtika_intent_create_listing', JSON.stringify({ ts: Date.now() }));
    }, { ...listing('navtika', 1, kinds.navtika.boat).data, description: 'Lepo ohranjeno plovilo.', _stepId: 'description', _exteriorUrls: [], _interiorUrls: [] });

    await page.goto(`${PORTAL.navtika}/registracija`);
    await page.waitForLoadState('networkidle');
    await expect(reminder(page)).toHaveCount(0);

    const other = await context.newPage();
    await mockListings(other);
    await other.goto(address);
    await other.waitForLoadState('networkidle');
    await expect(reminder(other)).toHaveCount(0);

    await page.goto(address);
    await reminder(page).getByRole('button', { name: 'Nadaljuj' }).click();
    await expect(page.locator('#fDesc')).toHaveValue('Lepo ohranjeno plovilo.');
    expect(asked).toEqual([]);
});
