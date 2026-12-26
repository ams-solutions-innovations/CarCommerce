// Every choice of the vehicle search must be able to find something that the listing form
// can store. A choice that no listing can match only ever gives an empty page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_EQUIPMENT_VALUES } from '../../src/data/equipment.js';
import { CATEGORIES_AVTO, CONDITIONS, MOTO_DRIVES, ORIGINS, TOW_BARS } from '../../src/data/listingCategories.js';
import { AVTO_ENGINE_CONFIG_OPTIONS, MOTO_ENGINE_CONFIG_OPTIONS } from '../../src/data/searchRelevance.js';
import { emptyDraft, listingDetails } from '../../src/lib/listingDraft.js';
import { matchesAdvancedSearch, normalizeSearchParams } from '../../src/services/advancedSearchFilters.js';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const form = read('src/pages/create-listing.js');

// What the form offers and keeps as it is, by the field that holds it.
const written = {
    fuel: ['Petrol', 'Dizel', 'Hibrid', 'Elektrika', 'LPG', 'CNG', 'Vodik'],
    transmission: ['Ročni', 'Avtomatski', 'Polavtomatski'],
    driveType: ['FWD (sprednji)', 'RWD (zadnji)', 'AWD / 4x4'],
    emissionClass: ['Euro 4', 'Euro 5', 'Euro 6', 'Euro 6d-temp', 'Euro 6d', 'Euro 7'],
    color: ['Bela', 'Črna', 'Siva', 'Srebrna', 'Modra', 'Rdeča', 'Zelena', 'Rumena', 'Rjava', 'Oranžna', 'Vijolična', 'Zlata', 'Bronasta', 'Druga'],
    colorType: ['solid', 'metallic', 'matte', 'pearl'],
    exhaustType: ['slip-on', 'full-system'],
};
const stages = ['Stage IIIA', 'Stage IIIB', 'Stage IV', 'Stage V'];
const connectors = ['Type 2', 'CCS2', 'CHAdeMO', 'Tesla (NACS)'];
const values = pairs => pairs.map(([value]) => value);

function* drafts() {
    for (const { id: category, subs } of CATEGORIES_AVTO) {
        const moto = category === 'moto';
        const machinery = category === 'mehanizacija';
        const each = (field, choices) => choices.map(value => ({ category, [field]: value }));
        yield { category };
        yield* subs.map(({ value }) => ({ category, subcategory: value, bodyType: value }));
        yield* each('condition', values(CONDITIONS));
        yield* each('origin', values(ORIGINS));
        yield* each('engineConfig', (moto ? MOTO_ENGINE_CONFIG_OPTIONS : AVTO_ENGINE_CONFIG_OPTIONS).map(({ v }) => v));
        yield* each('hybridType', ['PetrolHybrid', 'DizelHibrid', 'PlugIn', 'MildHibrid']).map(draft => ({ ...draft, fuel: 'Hibrid' }));
        for (const [field, choices] of Object.entries(written)) {
            if (field === 'driveType' && moto) yield* each('motoDrivetrain', values(MOTO_DRIVES));
            else yield* each(field, field === 'emissionClass' && machinery ? stages : choices);
        }
        if (!moto && !machinery) yield* each('trailerCoupling', values(TOW_BARS));
        yield* each('doorsCount', ['2', '3', '4', '5', '6']);
        yield* each('previousOwnersCount', ['1', '2', '3', '4', '5']);
        yield { category, fuel: 'Elektrika', connectors: moto ? [...connectors, 'Schuko'] : connectors };
        yield { category, warrantyIncluded: true, warrantyMonths: '24', factoryWarranty: true };
        yield { category, sellerType: 'business' };
        yield { category, equipment: [...ALL_EQUIPMENT_VALUES] };
    }
}
const listings = [...drafts()].map(draft => ({
    ...listingDetails({ ...emptyDraft(), make: 'Znamka', model: 'Model', mileageKm: '10', priceEur: '1000', ...draft }), year: 2020, priceEur: 1000,
}));

// Some filters say nothing about the other kind of vehicle and let it through; that is not a find.
const electric = car => car.fuel === 'Elektrika' || car.bodyType === 'EMoto';
const concerned = {
    chargingPlug: car => electric(car), cylinders: car => car.category === 'moto' && !electric(car), emissionClass: car => !electric(car),
    transmission: car => !electric(car), hybridType: car => car.fuel === 'Hibrid', hybridEngine: car => car.fuel === 'Hibrid',
    engineConfig: car => Boolean(car.engineConfig) || ['Elektrika', 'Hibrid'].includes(car.fuel),
};
const finds = query => {
    const params = normalizeSearchParams(new URLSearchParams(query));
    const [name] = Object.keys(query).slice(-1);
    return [...params].length > 0 && listings.filter(concerned[name] || (() => true)).some(car => matchesAdvancedSearch(car, params));
};

/** [name, value] of every checkbox, radio button and option on the page. */
function choicesOf(html) {
    const found = [];
    for (const [tag] of html.matchAll(/<input\b[^>]*>/g)) {
        const name = tag.match(/\bname="([^"]+)"/)?.[1];
        const value = tag.match(/\bvalue="([^"]*)"/)?.[1];
        if (name && value && /type="(?:checkbox|radio)"/.test(tag)) found.push([name, value]);
    }
    for (const [select] of html.matchAll(/<select\b[\s\S]*?<\/select>/g)) {
        const name = select.match(/\bname="([^"]+)"/)?.[1];
        if (name) for (const [, value] of select.matchAll(/<option value="([^"]+)"/g)) found.push([name, value]);
    }
    return found;
}
// Not about the vehicle: the auction, the place, and switches that widen a search.
const elsewhere = name => /^auc|^includeCall/.test(name) || ['cat', 'radius', 'country', 'region'].includes(name);

test('the choices tested here are the ones in the form', () => {
    for (const value of [...Object.values(written).flat(), ...stages, ...connectors, 'Schuko', 'PetrolHybrid', 'DizelHibrid', 'PlugIn', 'MildHibrid']) {
        assert.ok(form.includes(`'${value}'`) || form.includes(`"${value}"`), value);
    }
});

for (const view of ['advanced-search.avto.html', 'advanced-search-auctions.avto.html', 'oglasi.html']) {
    test(`every choice can find a listing: ${view}`, () => {
        const html = read(`public/views/${view}`);
        const choices = choicesOf(html).filter(([name]) => !elsewhere(name));
        assert.ok(choices.length > 60, `${choices.length} choices read`);
        assert.deepEqual(choices.filter(([name, value]) => !finds({ [name]: value })).map(choice => choice.join('=')), []);

        const grids = [...html.matchAll(/id="(grid-[a-z]+|motoMainGrid|motoSubGrid)"/g)];
        const categories = { 'grid-cars': 'avto', motoMainGrid: 'moto', motoSubGrid: 'moto', 'grid-leisure': 'prosti-cas' };
        const cards = [...html.matchAll(/body-type-card[^>]*data-value="([^"]+)"/g)]
            .map(card => [categories[grids.filter(grid => grid.index < card.index).at(-1)?.[1]], card[1]]).filter(([category]) => category);
        assert.deepEqual(cards.filter(([cat, bodyType]) => !finds({ cat, bodyType })).map(card => card.join('=')), []);
        if (view !== 'oglasi.html') assert.ok(cards.length > 25, `${cards.length} cards read`);
    });
}

test('saved links with choices that are gone still find listings', () => {
    const cleaned = query => String(normalizeSearchParams(new URLSearchParams(query)));
    assert.equal(cleaned('stroke=4T&history=Garaged,NonSmoker&ac=Ročna&features=IMU&interior=Blago&engineType=Drugo'), '');
    assert.equal(cleaned('condition=DnevnaRegistracija,Rabljeno'), 'condition=Rabljeno');
    assert.equal(cleaned('features=ABS,AntiWheelie&exhaustType=SlipOn'), 'features=ABS%2CWheelieControl&exhaustType=slip-on');
    assert.equal(cleaned('chargingPlug=Tesla'), 'connector=Tesla+%28NACS%29');
});

test('a motorcycle engine layout tells the number of cylinders', () => {
    const matches = (engineConfig, query) => matchesAdvancedSearch({ category: 'moto', fuel: 'Petrol', priceEur: 5000, year: 2020, engineConfig },
        normalizeSearchParams(new URLSearchParams({ cat: 'moto', ...query })));
    assert.equal(matches('V2 90°', { cylinders: '2' }), true);
    assert.equal(matches('V2 90°', { cylinders: '4' }), false);
    assert.equal(matches('Wankel', { cylinders: 'Wankel' }), true);
    assert.equal(matches('', { cylinders: '2' }), false);
});
