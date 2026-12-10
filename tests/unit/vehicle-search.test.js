import assert from 'node:assert/strict';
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

test('motorcycle technical filters use structured cylinders and recognize electric body types', () => {
    const moto = { category: 'moto', priceEur: 7000, fuel: 'Petrol', cylinders: 2, engine_code: 'I2 270°' };
    const params = new URLSearchParams({ cat: 'moto', cylFilters: JSON.stringify([{ cylinders: '2', layout: 'I2 270°' }]) });
    assert.equal(matchesVehicleOffer(moto, params), true);
    assert.equal(matchesVehicleOffer({ ...moto, engine_code: 'V2' }, params), false);
    assert.equal(matches({ ...moto, bodyType: 'EMoto', fuel: '' }, 'cat=moto&bodyType=EVozila&stroke=4T'), true);
});
