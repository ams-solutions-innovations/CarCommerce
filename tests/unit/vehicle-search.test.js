import assert from 'node:assert/strict';
import { isNearTown } from '../../src/data/towns.js';
import test from 'node:test';
import { matchesVehicleOffer, normalizeSearchParams } from '../../src/services/advancedSearchFilters.js';

const car = (fuel, extra = {}) => ({ category: 'avto', priceEur: 20_000, fuel, ...extra });
const matches = (listing, query) => matchesVehicleOffer(listing, normalizeSearchParams(new URLSearchParams(query)));

test('displacement applies to combustion cars but keeps selected electric cars', () => {
    const query = 'cat=avto&fuel=Electric,Petrol&displacementFrom=1600&priceTo=25000';
    assert.equal(matches(car('Elektrika'), query), true);
    assert.equal(matches(car('Petrol', { engineCc: 1800 }), query), true);
    assert.equal(matches(car('Petrol', { engineCc: 1400 }), query), false);
    assert.equal(matches(car('Electric', { priceEur: 30_000 }), query), false);
});

test('electric and plug-in limits apply independently and use the electric range', () => {
    const query = 'fuel=Elektrika,Hibrid&hybridType=Plug-in+hibrid&rangeKmFrom=300&phevRangeKmFrom=50';
    assert.equal(matches(car('Elektrika', { electricRangeKm: 350 }), query), true);
    assert.equal(matches(car('Elektrika', { electricRangeKm: 250 }), query), false);
    assert.equal(matches(car('Priključni hibrid', { electricRangeKm: 60 }), query), true);
    assert.equal(matches(car('Priključni hibrid', { electricRangeKm: 40, rangeKm: 500 }), query), false);
    assert.equal(matches(car('Hibrid', { electricRangeKm: 100 }), query), false);
    assert.equal(matches(car('Plug-in Hybrid', { electricRangeKm: 60 }), 'fuel=Hibrid&hybridType=Plug-in+hibrid&rangeKmFrom=50'), true);
});

test('explicit V8 narrows the parent and charging plugs only constrain relevant cars', () => {
    assert.equal(matches(car('Petrol', { engineLayout: 'V8' }), 'engineConfig=V-Engine,V8'), true);
    assert.equal(matches(car('Petrol', { engineLayout: 'V6' }), 'engineConfig=V-Engine,V8'), false);
    const query = 'fuel=Electric,Petrol&chargingPlug=CCS2';
    assert.equal(matches(car('Electric', { connectors: ['CCS2'] }), query), true);
    assert.equal(matches(car('Electric', { connectors: ['Type 2'] }), query), false);
    assert.equal(matches(car('Petrol'), query), true);
});

test('choices recorded as equipment, dealers and one seller are found', () => {
    const stored = car('Petrol', { ownerId: 'seller-1', sellerType: 'business', equipment: ['ParkSensorRear', 'RearCamera', 'AirbagCurtain', 'AdaptiveCruise', 'Leather', 'Climate3Zone'] });
    for (const query of ['parking=Zadaj,Kamera', 'airbags=Zavesa', 'cruiseControl=ACC', 'interior=Usnje,Blago', 'ac=Avtomatska3%2B', 'vendor=Dealer', 'sellerType=dealer', 'seller=seller-1']) {
        assert.equal(matches(stored, query), true, query);
        assert.equal(matches(car('Petrol', { ownerId: 'seller-2', sellerType: 'private' }), query), false, query);
    }
    assert.equal(matches(stored, 'parking=Zadaj,Spredaj'), false);
    assert.equal(matches(car('Petrol'), 'vendor=Private'), true);
});

test('a town finds listings that state only their region', () => {
    const inRegion = (country, region) => car('Petrol', { location: { country, region } });
    const found = query => [['SI', 'Osrednjeslovenska'], ['SI', 'Gorenjska'], ['SI', 'Pomurska'], ['HR', 'Grad Zagreb'], ['SI', '']]
        .filter(place => matches(inRegion(...place), query)).map(place => place[1]);
    assert.deepEqual(found('city=Ljubljana'), ['Osrednjeslovenska']);
    assert.deepEqual(found('city=Ljubljana&radius=80'), ['Osrednjeslovenska', 'Gorenjska']);
    assert.deepEqual(found('city=Ljubljana&radius=150'), ['Osrednjeslovenska', 'Gorenjska', 'Pomurska', 'Grad Zagreb']);
    assert.deepEqual(found('city=dom%C5%BEale'), ['Osrednjeslovenska']);
    assert.deepEqual(found('city=Neznani+kraj&radius=150'), []);
    const exact = car('Petrol', { location: { country: 'SI', region: 'Osrednjeslovenska', lat: 46.36, lng: 14.11 } });
    assert.equal(matches(exact, 'city=Ljubljana&radius=30'), false);
    assert.equal(matches(exact, 'city=Bled&radius=15'), true);
});

test('machinery is found among commercial vehicles, a truck by its group', () => {
    const stock = {
        digger: { category: 'mehanizacija', bodyType: 'Gradbena' }, forklift: { category: 'mehanizacija', bodyType: 'Vilicarji' },
        truck: { category: 'gospodarska', bodyType: 'Tovorna' }, bus: { category: 'gospodarska', bodyType: 'Avtobus' }, car: { category: 'avto', bodyType: 'Limuzina' },
    };
    const found = query => Object.keys(stock).filter(name => matches({ priceEur: 9000, ...stock[name] }, query));
    assert.deepEqual(found('cat=gospodarska'), ['digger', 'forklift', 'truck', 'bus']);
    assert.deepEqual(found('cat=mehanizacija'), ['digger', 'forklift']);
    assert.deepEqual(found('cat=gospodarska&bodyType=Gradbena'), ['digger']);
    assert.deepEqual(found(`cat=gospodarska&bodyType=${encodeURIComponent('Vlačilec')}`), ['truck']);
    assert.deepEqual(found(`cat=gospodarska&bodyType=${encodeURIComponent('Bager na kolesih')}`), ['digger']);
    assert.deepEqual(found('cat=avto'), ['car']);
});

test('motorcycle technical filters use structured cylinders and recognize electric body types', () => {
    const moto = { category: 'moto', priceEur: 7000, fuel: 'Petrol', cylinders: 2, engine_code: 'I2 270°' };
    const params = new URLSearchParams({ cat: 'moto', cylFilters: JSON.stringify([{ cylinders: '2', layout: 'I2 270°' }]) });
    assert.equal(matchesVehicleOffer(moto, params), true);
    assert.equal(matchesVehicleOffer({ ...moto, engine_code: 'V2' }, params), false);
    assert.equal(matches({ ...moto, bodyType: 'EMoto', fuel: '' }, 'cat=moto&bodyType=EVozila&stroke=4T'), true);
});

test('every choice of the sidebar finds what the listing form stores', () => {
    const found = (stock, query) => Object.keys(stock).filter(name => matches(car('Petrol', stock[name]), query));

    const conditions = { used: { condition: 'Rabljeno' }, unused: { condition: 'Novo' }, demo: { condition: 'Razstavno vozilo' }, classic: { condition: 'Starodobnik' } };
    assert.deepEqual(found(conditions, 'condition=Novo'), ['unused']);
    assert.deepEqual(found(conditions, 'condition=Razstavno'), ['demo']);
    // Older addresses and saved searches.
    assert.deepEqual(found(conditions, 'condition=Novo+vozilo,Testno+vozilo'), ['unused', 'demo']);

    const colors = { white: { color: 'Bela' }, violet: { color: 'Vijolična' }, unstated: {} };
    assert.deepEqual(found(colors, 'color=Drugo'), ['violet']);
    assert.deepEqual(found(colors, 'color=Bela,Drugo'), ['white', 'violet']);

    const bodies = { saloon: { bodyType: 'Limuzina' }, older: { vehicleType: 'Karavan' }, special: { bodyType: 'Pogrebno vozilo' } };
    assert.deepEqual(found(bodies, 'cat=avto&bodyType=Drugo'), ['special']);

    const damaged = { sound: { condition: 'Rabljeno' }, parts: { condition: 'Za dele' } };
    assert.deepEqual(found(damaged, 'damaged=exclude'), ['sound']);
});

test('the kind and the engine narrow the choice of hybrids', () => {
    const stock = {
        full: { fuel: 'Hibrid', hybridType: 'PetrolHybrid' }, diesel: { fuel: 'Hibrid', hybridType: 'DizelHibrid' }, mild: { fuel: 'Hibrid', hybridType: 'MildHibrid' },
        plugIn: { fuel: 'Hibrid', hybridType: 'PlugIn' }, dieselPlugIn: { fuel: 'Hibrid', hybridType: 'PlugIn', title: 'Mercedes-Benz C 300 de' }, petrol: { fuel: 'Petrol' },
    };
    const found = query => Object.keys(stock).filter(name => matches(car('', stock[name]), query));
    assert.deepEqual(found('fuel=Hibrid'), ['full', 'diesel', 'mild', 'plugIn', 'dieselPlugIn']);
    assert.deepEqual(found('fuel=Hibrid,Plug-in+hibrid'), ['plugIn', 'dieselPlugIn']);
    assert.deepEqual(found('fuel=Hibrid,Plug-in+hibrid,Dizel+hibrid'), ['dieselPlugIn']);
    assert.deepEqual(found('fuel=Bencin,Hibrid,Bencin+hibrid'), ['full', 'mild', 'plugIn', 'petrol']);
    assert.deepEqual(found('fuel=Hibrid&hybridEngine=Dizel+hibrid'), ['diesel', 'dieselPlugIn']);
});

test('a listing that names its town is found by the distance from it, a village by its region', () => {
    const at = city => ({ country: 'SI', region: 'Gorenjska', city });
    assert.equal(isNearTown(at('Kranj'), 'Kranj'), true);
    assert.equal(isNearTown(at('Jesenice'), 'Kranj', 15), false);
    assert.equal(isNearTown(at('Jesenice'), 'Kranj', 50), true);
    assert.equal(isNearTown(at('Jesenice'), 'Kranj'), false);
    assert.equal(isNearTown(at('Vas pod goro'), 'Kranj', 30), true);
    assert.equal(isNearTown(at('Vas pod goro'), 'Kranj'), false);
    assert.equal(isNearTown(at('Vas pod goro'), 'Gorenjska'), true);
    assert.equal(isNearTown(at(''), 'Kranj', 15), true);
});
